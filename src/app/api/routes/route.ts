import {type NextRequest, NextResponse} from "next/server";
import {getCachedCityRoutes} from "@entities/bus/server";
import {filterRoutesByCity} from "@entities/city";
import type {RawCityRoute} from "@shared/types/transit";
import {ApiValidators} from "@shared/api";
import {isAdminOrCronAuthorized} from "@shared/api/adminAuth";
import {invalidateCacheByPrefix} from "@shared/cache/server";

export const dynamic = "force-dynamic";

const CACHE_CONTROL_HEADER =
    "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800, stale-if-error=604800";

const routeNumbersCache = new WeakMap<RawCityRoute[], Record<string, string[]>>();

function getOrBuildRouteNumbersMap(routes: RawCityRoute[]): Record<string, string[]> {
    const cached = routeNumbersCache.get(routes);
    if (cached) return cached;

    const routeNumbersMap: Record<string, string[]> = {};
    for (const item of routes) {
        const rNo = String(item.routeno);
        if (!routeNumbersMap[rNo]) {
            routeNumbersMap[rNo] = [];
        }
        if (!routeNumbersMap[rNo].includes(item.routeid)) {
            routeNumbersMap[rNo].push(item.routeid);
        }
    }
    routeNumbersCache.set(routes, routeNumbersMap);
    return routeNumbersMap;
}

/**
 * GET /api/routes?cityCode=...&routeNo=...
 * Returns routes for a city.
 * - Defaults to Wonju ("32020") if cityCode is unspecified.
 * - Shares unified L1 memory cache (`routes:{cityCode}:all`) across full-list and single-route queries.
 */
export async function GET(request: NextRequest) {
    const {searchParams} = request.nextUrl;
    const cityCode = searchParams.get("cityCode") || "32020";
    const routeNo = searchParams.get("routeNo") || undefined;
    const forceRefresh = searchParams.get("refresh") === "true" && isAdminOrCronAuthorized(request);

    if (!ApiValidators.isValidCityCode(cityCode)) {
        return NextResponse.json(
            {error: "Invalid cityCode parameter"},
            {status: 400}
        );
    }

    if (forceRefresh) {
        invalidateCacheByPrefix([`routes:${cityCode}`, `routes-map:${cityCode}`]);
    }

    try {
        const result = await getCachedCityRoutes(cityCode, routeNo);
        if (!result.data || result.data.length === 0) {
            invalidateCacheByPrefix([`routes:${cityCode}`, `routes-map:${cityCode}`]);
        }

        const routes = filterRoutesByCity(cityCode, result.data || []);
        const routeNumbersMap = getOrBuildRouteNumbersMap(routes);

        const shouldSkipCdnCache = routes.length === 0 || Boolean(result.meta?.degraded);

        return NextResponse.json(
            {
                cityCode,
                route_numbers: routeNumbersMap,
                routes,
                count: routes.length,
            },
            {
                headers: {
                    "Cache-Control": shouldSkipCdnCache ? "no-store" : CACHE_CONTROL_HEADER,
                    ...(result.meta ? {
                        "X-Cache-Status": result.meta.status,
                        "X-Cache-Layer": result.meta.layer,
                        ...(result.meta.degraded ? {"X-Cache-Degraded": "true"} : {}),
                    } : {}),
                },
            }
        );
    } catch (err) {
        console.error(`[API /api/routes city=${cityCode}]`, err);
        return NextResponse.json(
            {error: "Failed to fetch routes for requested city"},
            {status: 500}
        );
    }
}
