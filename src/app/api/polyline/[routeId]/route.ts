import {type NextRequest, NextResponse} from "next/server";
import {getCityBoundaryErrorMessage, WONJU_CITY_CODE} from "@entities/city";
import {ApiValidators} from "@shared/api";
import {
    artifactStore,
    type CachedData,
    distributedCache,
    peekCached,
    setCached,
    trackBackgroundPromise,
} from "@shared/cache/server";
import {generateSingleRoutePolyline} from "@entities/route/routeSyncService";
import type {GeoPolyline} from "@entities/route/types";

export const dynamic = "force-dynamic";

const CACHE_CONTROL_HEADER =
    "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000, stale-if-error=2592000";

const POLYLINE_TTL_SECONDS = 86400; // 24 hours in L1 memory

type PolylineLoadResult = {
    polyline: GeoPolyline | null;
    cacheStatus: "hit" | "miss" | "bypass";
    cacheLayer: "memory" | "redis" | "blob" | "disk" | "origin" | "fallback";
};

const inflightPolylineLoads = new Map<string, Promise<PolylineLoadResult>>();

async function loadPolylineCold(
    routeId: string,
    cityCode: string,
    cacheKey: string,
    routeNo?: string
): Promise<PolylineLoadResult> {
    // 1b. Check L2 Redis Cache
    try {
        const l2 = await distributedCache.get<CachedData<GeoPolyline>>(cacheKey, 350);
        if (l2?.data && !l2.data.is_fallback && Array.isArray(l2.data.stops) && l2.data.stops.length > 0) {
            setCached(cacheKey, l2.data);
            return {polyline: l2.data, cacheStatus: "hit", cacheLayer: "redis"};
        }
    } catch {
        // Continue to artifactStore
    }

    // 2. Check /tmp, Vercel Blob (legacy un-namespaced fallback only for Wonju 32020), and bundled public/routes/
    try {
        const stored =
            (await artifactStore.getJson<GeoPolyline>(`routes/${cityCode}/${routeId}.json`)) ??
            (cityCode === WONJU_CITY_CODE
                ? await artifactStore.getJson<GeoPolyline>(`routes/${routeId}.json`)
                : null);
        if (stored?.data && !stored.data.is_fallback && Array.isArray(stored.data.stops) && stored.data.stops.length > 0) {
            setCached(cacheKey, stored.data);
            trackBackgroundPromise(distributedCache.set(cacheKey, {
                data: stored.data,
                timestamp: Date.now()
            }, 7 * 86400));
            return {
                polyline: stored.data,
                cacheStatus: "hit",
                cacheLayer: stored.source === "blob" ? "blob" : "disk",
            };
        }
    } catch {
        // Continue to generator
    }

    // 3. Generate on-demand via OSRM + TAGO (with request deduplication)
    try {
        const polyline = await generateSingleRoutePolyline(routeId, cityCode, routeNo);
        if (polyline) {
            if (polyline.is_fallback) {
                return {polyline, cacheStatus: "bypass", cacheLayer: "fallback"};
            }
            setCached(cacheKey, polyline);
            trackBackgroundPromise(distributedCache.set(cacheKey, {data: polyline, timestamp: Date.now()}, 7 * 86400));
            return {polyline, cacheStatus: "miss", cacheLayer: "origin"};
        }
    } catch (err) {
        console.error(`[API /api/polyline/${routeId} city=${cityCode}] Generator error:`, err);
    }

    return {polyline: null, cacheStatus: "miss", cacheLayer: "origin"};
}

/**
 * GET /api/polyline/[routeId]?cityCode=...&routeNo=...
 * Returns the full GeoPolyline object for any city in South Korea.
 * 1. Checks L1 in-memory cache for sub-millisecond response
 * 2. Coalesces concurrent cold reads across L2 Redis, Vercel Blob/FS, and on-demand OSRM generation
 */
export async function GET(
    request: NextRequest,
    {params}: { params: Promise<{ routeId: string }> }
) {
    const {routeId} = await params;
    if (!routeId || !ApiValidators.isValidRouteId(routeId)) {
        return NextResponse.json({error: "Invalid routeId parameter"}, {status: 400});
    }

    const {searchParams} = request.nextUrl;
    const cityCode = ApiValidators.resolveCityCode(searchParams.get("cityCode"));
    const routeNo = searchParams.get("routeNo") || undefined;

    // Boundary check: Wonju (32020) and Hoengseong (32320)
    const boundaryError = getCityBoundaryErrorMessage(cityCode, routeId);
    if (boundaryError) {
        return NextResponse.json({error: boundaryError}, {status: 404});
    }

    const cacheKey = `polyline:${cityCode}:${routeId}`;

    // 1. Check L1 In-Memory Cache
    const memCached = peekCached<GeoPolyline>(cacheKey, POLYLINE_TTL_SECONDS);
    if (memCached?.data && !memCached.data.is_fallback) {
        return NextResponse.json(memCached.data, {
            status: 200,
            headers: {
                "Cache-Control": CACHE_CONTROL_HEADER,
                "X-Cache-Status": "hit",
                "X-Cache-Layer": "memory",
            },
        });
    }

    let pending = inflightPolylineLoads.get(cacheKey);
    if (!pending) {
        pending = loadPolylineCold(routeId, cityCode, cacheKey, routeNo).finally(() => {
            inflightPolylineLoads.delete(cacheKey);
        });
        inflightPolylineLoads.set(cacheKey, pending);
    }

    const result = await pending;
    if (!result.polyline) {
        return NextResponse.json({error: `Polyline not found for route ${routeId}`}, {status: 404});
    }

    if (result.polyline.is_fallback) {
        return NextResponse.json(result.polyline, {
            status: 200,
            headers: {
                "Cache-Control": "no-store, max-age=0",
                "X-Cache-Status": "bypass",
                "X-Cache-Layer": "fallback",
            },
        });
    }

    return NextResponse.json(result.polyline, {
        status: 200,
        headers: {
            "Cache-Control": CACHE_CONTROL_HEADER,
            "X-Cache-Status": result.cacheStatus,
            "X-Cache-Layer": result.cacheLayer,
        },
    });
}
