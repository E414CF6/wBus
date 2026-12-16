import {ApiValidators, createApiHandler} from "@shared/api";
import type {BusStop} from "@entities/station/types";
import type {GeoPolyline} from "@entities/route/types";
import {buildCacheControl} from "@shared/cache/cachePolicy";
import {getCachedOrFetch, peekCached, warmL1BatchFromDistributedCache} from "@shared/cache/server";
import {mapWithConcurrencyLimit} from "@shared/utils/concurrency";
import {fetchRouteStops, getCachedCityRoutes} from "@entities/bus/server";
import {filterRouteIdsByCity} from "@entities/city";

// Always treat this route as dynamic to avoid static build-time serialization
export const dynamic = "force-dynamic";

async function getRouteStopsForCity(routeName: string, cityCode: string): Promise<BusStop[]> {
    try {
        const routesResult = await getCachedCityRoutes(cityCode, routeName);
        const rawRoutes = routesResult.data || [];
        const matched = rawRoutes.filter((r) => String(r.routeno) === routeName || r.routeid === routeName);
        if (matched.length === 0) return [];
        const routeIds = filterRouteIdsByCity(cityCode, matched.map((r) => r.routeid));
        if (routeIds.length === 0) return [];

        const stopMap = new Map<string, BusStop>();
        const uncachedPolyIds = routeIds.filter((rId) => {
            const cachedPoly = peekCached<GeoPolyline>(`polyline:${cityCode}:${rId}`, 86400);
            return !cachedPoly?.data?.stops?.length;
        });
        const warmResult = uncachedPolyIds.length > 1
            ? await warmL1BatchFromDistributedCache<BusStop[]>(
                uncachedPolyIds.map((rId) => ({
                    key: `bus-stops:${cityCode}:${rId}`,
                    ttlSeconds: 3600,
                    staleWhileRevalidateSeconds: 86400,
                })),
                350
            )
            : null;

        const settled = await mapWithConcurrencyLimit(
            routeIds,
            async (rId) => {
                // 1. Check if polyline is already cached in L1 memory (contains stops)
                const cachedPoly = peekCached<GeoPolyline>(`polyline:${cityCode}:${rId}`, 86400);
                if (cachedPoly?.data?.stops?.length) {
                    return cachedPoly.data.stops.map((s) => ({
                        nodeid: s.id,
                        nodenm: s.name,
                        nodeno: String(s.nodeno ?? ""),
                        gpslati: Number(s.lat ?? 0),
                        gpslong: Number(s.lon ?? 0),
                        nodeord: Number(s.ord ?? 0),
                        updowncd: Number(s.ud ?? 0),
                    }));
                }

                // 2. Otherwise use shared bus-stops L1 + Redis cache
                const cacheKey = `bus-stops:${cityCode}:${rId}`;
                const cachedStops = await getCachedOrFetch(
                    cacheKey,
                    () => fetchRouteStops(rId, cityCode),
                    {
                        ttlSeconds: 3600,
                        staleWhileRevalidateSeconds: 86400,
                        staleIfErrorSeconds: 86400,
                        shouldCache: (stops) => Array.isArray(stops) && stops.length > 0,
                        useDistributedCache: true,
                        ...(warmResult?.checkedL2Keys.has(cacheKey) ? {skipL2Lookup: true} : {}),
                    }
                );
                return cachedStops.data || [];
            },
            {concurrency: 4, staggerMs: 15}
        );

        for (const res of settled) {
            if (res.status === "fulfilled" && Array.isArray(res.value)) {
                for (const s of res.value) {
                    const key = `${s.nodeid}-${s.updowncd ?? ""}`;
                    if (!stopMap.has(key)) {
                        stopMap.set(key, {
                            nodeid: s.nodeid,
                            nodenm: s.nodenm,
                            nodeno: String(s.nodeno ?? ""),
                            gpslati: Number(s.gpslati),
                            gpslong: Number(s.gpslong),
                            nodeord: Number(s.nodeord ?? 0),
                            updowncd: Number(s.updowncd ?? 0),
                        });
                    }
                }
            }
        }

        return Array.from(stopMap.values());
    } catch (e) {
        console.error(`[getRouteStopsForCity] Failed to fetch stops for city ${cityCode}:`, e);
        return [];
    }
}

const CACHE_CONTROL = buildCacheControl({
    ttlSeconds: 3600,
    maxAgeSeconds: 300,
    sMaxAgeSeconds: 86400,
    staleWhileRevalidateSeconds: 86400,
    staleIfErrorSeconds: 86400,
});

export const GET = createApiHandler<BusStop[]>({
    paramKey: "routeName",
    cacheKey: (id, ctx) => {
        const cityCode = ApiValidators.resolveCityCode(ctx.searchParams.get("cityCode"));
        return `route-stops:${cityCode}:${id}`;
    },
    fetcher: async (routeName, ctx) => {
        const cityCode = ApiValidators.resolveCityCode(ctx.searchParams.get("cityCode"));
        return await getRouteStopsForCity(routeName, cityCode);
    },
    ttl: 3600,
    errorMessage: "Failed to fetch route stops",
    cacheControl: CACHE_CONTROL,
    shouldCache: (data) => Array.isArray(data) && data.length > 0,
    resolveCacheControl: (result) =>
        !result.data || result.data.length === 0 || result.meta?.degraded ? "no-store" : CACHE_CONTROL,
    loggerPrefix: "route-stops",
    validate: ApiValidators.isValidRouteName,
    cacheOptions: {
        staleWhileRevalidateSeconds: 86400,
        staleIfErrorSeconds: 86400,
        useDistributedCache: true,
    },
});
