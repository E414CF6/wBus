import {ApiValidators, createApiHandler} from "@shared/api";
import {fetchRouteStops, type RawBusStop} from "@entities/bus/server";

import {buildCacheControl} from "@shared/cache/cachePolicy";

// Always treat this route as dynamic to avoid static build-time serialization
export const dynamic = "force-dynamic";

const CACHE_CONTROL = buildCacheControl({
    ttlSeconds: 3600,
    maxAgeSeconds: 300,
    sMaxAgeSeconds: 86400,
    staleWhileRevalidateSeconds: 86400,
    staleIfErrorSeconds: 86400,
});

export const GET = createApiHandler<RawBusStop[]>({
    paramKey: "routeId",
    cacheKey: (id, ctx) => {
        const cityCode = ApiValidators.resolveCityCode(ctx.searchParams.get("cityCode"));
        return `bus-stops:${cityCode}:${id}`;
    },
    fetcher: (id, ctx) => {
        const cityCode = ApiValidators.resolveCityCode(ctx.searchParams.get("cityCode"));
        return fetchRouteStops(id, cityCode);
    },
    ttl: 3600,
    errorMessage: "Failed to fetch stop data",
    cacheControl: CACHE_CONTROL,
    loggerPrefix: "bus-stops",
    validate: ApiValidators.isValidRouteId,
    shouldCache: (stops) => Array.isArray(stops) && stops.length > 0,
    resolveCacheControl: (res) =>
        !res.data || res.data.length === 0 || res.meta?.degraded ? "no-store" : CACHE_CONTROL,
    cacheOptions: {
        staleWhileRevalidateSeconds: 86400,
        staleIfErrorSeconds: 86400,
        useDistributedCache: true,
    },
});
