import {type NextRequest, NextResponse} from "next/server";
import {
    fetchBusLocations,
    getAdaptiveTtlSeconds,
    getCachedCityRoutes,
    getClientPollHint,
    type RawBusLocation,
    warmRouteWindowResources,
} from "@entities/bus/server";
import {filterRouteIdsByCity} from "@entities/city";
import {type CacheMeta, getCachedOrFetch, warmL1BatchFromDistributedCache} from "@shared/cache/server";
import {mapWithConcurrencyLimit} from "@shared/utils/concurrency";

import {ApiValidators} from "@shared/api";
import {
    LIVE_BUS_CACHE_CONTROL_HEADER,
    LIVE_BUS_CACHE_OPTIONS,
    OUT_OF_SERVICE_CACHE_CONTROL_HEADER,
} from "./busRouteConfig";

export const dynamic = "force-dynamic";

const MAX_ROUTE_NAME_VARIANTS = 30;
const MAX_QUERY_ROUTE_IDS = 15;

type ResolvedBusRoutes =
    | { ok: true; routeIds: string[]; routeName?: string; lookupDegraded?: boolean }
    | { ok: false; response: NextResponse };

async function resolveBusRouteIds(searchParams: URLSearchParams, cityCode: string): Promise<ResolvedBusRoutes> {
    const routeNameParam = searchParams.get("routeName");
    if (routeNameParam !== null) {
        const routeName = routeNameParam.trim();
        if (!ApiValidators.isValidRouteName(routeName)) {
            return {
                ok: false,
                response: NextResponse.json({error: "Invalid routeName parameter"}, {status: 400}),
            };
        }

        const routesResult = await getCachedCityRoutes(cityCode, routeName);
        const rawRoutes = routesResult.data || [];
        const matched = rawRoutes.filter((r) => String(r.routeno) === routeName || r.routeid === routeName);
        const routeIds = filterRouteIdsByCity(
            cityCode,
            Array.from(new Set(matched.map((r) => r.routeid)))
        ).slice(0, MAX_ROUTE_NAME_VARIANTS);

        return {
            ok: true,
            routeIds,
            routeName,
            lookupDegraded: Boolean(routesResult.meta?.degraded) || rawRoutes.length === 0,
        };
    }

    const routeIdsParam = searchParams.get("routeIds");
    if (!routeIdsParam) {
        return {
            ok: false,
            response: NextResponse.json(
                {error: "Missing required query parameter: routeName or routeIds. To fetch bus timetables, please use /api/schedule."},
                {status: 400}
            ),
        };
    }

    const routeIds = filterRouteIdsByCity(
        cityCode,
        routeIdsParam
            .split(",")
            .map((id) => id.trim())
            .filter((id) => ApiValidators.isValidRouteId(id))
            .slice(0, MAX_QUERY_ROUTE_IDS)
    );

    if (routeIds.length === 0) {
        return {
            ok: false,
            response: NextResponse.json({error: "Invalid or empty routeIds parameter"}, {status: 400}),
        };
    }

    return {ok: true, routeIds};
}

/**
 * GET /api/bus
 * Returns batched real-time bus locations for a route name (`?routeName=...`) or explicit route IDs (`?routeIds=...`).
 */
export async function GET(request: NextRequest) {
    const {searchParams} = request.nextUrl;
    const cityCode = ApiValidators.resolveCityCode(searchParams.get("cityCode"));

    try {
        const resolved = await resolveBusRouteIds(searchParams, cityCode);
        if (!resolved.ok) {
            return resolved.response;
        }

        const {routeIds, routeName, lookupDegraded} = resolved;
        if (routeIds.length === 0) {
            const degraded = Boolean(lookupDegraded);
            const emptyMeta: CacheMeta = {
                status: degraded ? "fallback" : "hit",
                layer: "edge",
                ageMs: 0,
                count: 0,
                routes: [],
                ...(routeName ? {routeName} : {}),
                degraded,
                ...(!degraded ? {inService: false} : {}),
            };
            return NextResponse.json(
                {
                    data: [],
                    timestamp: Date.now(),
                    meta: emptyMeta,
                },
                {
                    headers: {
                        "Cache-Control": "no-store",
                        "X-Batch-Routes-Count": "0",
                        ...(degraded ? {"X-Cache-Degraded": "true"} : {}),
                    },
                }
            );
        }

        await warmRouteWindowResources(cityCode);

        const batchItems = routeIds.map((routeId) => ({
            routeId,
            key: `bus:${cityCode}:${routeId}`,
            ttlSeconds: getAdaptiveTtlSeconds(routeId, 8, 15, cityCode),
        }));
        const warmResult = typeof warmL1BatchFromDistributedCache === "function"
            ? await warmL1BatchFromDistributedCache<RawBusLocation[]>(
                batchItems.map((item) => ({
                    key: item.key,
                    ttlSeconds: item.ttlSeconds,
                    staleWhileRevalidateSeconds: LIVE_BUS_CACHE_OPTIONS.staleWhileRevalidateSeconds,
                })),
                LIVE_BUS_CACHE_OPTIONS.l2TimeoutMs
            )
            : null;

        let hasDegraded = false;
        let maxAgeMs = 0;
        const settled = await mapWithConcurrencyLimit(batchItems, async ({routeId, key, ttlSeconds}) => {
            const res = await getCachedOrFetch<RawBusLocation[]>(key, () => fetchBusLocations(routeId, {cityCode}), {
                ttlSeconds,
                ...LIVE_BUS_CACHE_OPTIONS,
                ...(warmResult?.checkedL2Keys.has(key) ? {skipL2Lookup: true} : {}),
                ...(warmResult?.staleL2Fallbacks.has(key) ? {staleFallback: warmResult.staleL2Fallbacks.get(key)} : {}),
            });
            if (res.meta?.degraded) {
                hasDegraded = true;
            }
            if (typeof res.meta?.ageMs === "number" && Number.isFinite(res.meta.ageMs)) {
                maxAgeMs = Math.max(maxAgeMs, res.meta.ageMs);
            }
            return res.data || [];
        }, {concurrency: 4, staggerMs: 15});

        const allBuses: RawBusLocation[] = [];
        let anySuccess = false;

        for (const res of settled) {
            if (res.status === "fulfilled" && Array.isArray(res.value)) {
                allBuses.push(...res.value);
                anySuccess = true;
            } else if (res.status === "rejected") {
                hasDegraded = true;
            }
        }

        if (!anySuccess && routeIds.length > 0) {
            return NextResponse.json({error: "Failed to fetch bus telemetry for requested routes"}, {status: 502});
        }

        const pollHint = allBuses.length > 0 ? {inService: true} : getClientPollHint(routeIds, cityCode);
        const cacheControlHeader = hasDegraded
            ? (allBuses.length > 0
                ? "public, max-age=1, s-maxage=3, stale-if-error=30"
                : "no-store")
            : pollHint.inService === false
                ? OUT_OF_SERVICE_CACHE_CONTROL_HEADER
                : LIVE_BUS_CACHE_CONTROL_HEADER;
        const headers: Record<string, string> = {
            "Cache-Control": cacheControlHeader,
            "X-Batch-Routes-Count": String(routeIds.length),
        };
        if (hasDegraded) {
            headers["X-Cache-Degraded"] = "true";
        }

        const batchMeta: CacheMeta = {
            status: hasDegraded ? "fallback" : "hit",
            layer: "edge",
            ageMs: maxAgeMs,
            count: allBuses.length,
            routes: routeIds,
            ...(routeName ? {routeName} : {}),
            degraded: hasDegraded,
            ...pollHint,
        };

        return NextResponse.json({
            data: allBuses,
            timestamp: Date.now(),
            meta: batchMeta,
        }, {headers});
    } catch (err) {
        console.error("[API /bus batch]", err);
        return NextResponse.json({error: "Internal server error fetching batched bus telemetry"}, {status: 500});
    }
}
