import {ApiValidators, createApiHandler} from "@shared/api";
import {
    fetchBusLocations,
    getAdaptiveTtlSeconds,
    getClientPollHint,
    type RawBusLocation,
    warmRouteWindowResources,
} from "@entities/bus/server";
import {
    LIVE_BUS_CACHE_CONTROL_HEADER,
    LIVE_BUS_CACHE_OPTIONS,
    OUT_OF_SERVICE_CACHE_CONTROL_HEADER,
} from "../busRouteConfig";

// Always treat this route as dynamic to avoid prepended 404s on deploy
export const dynamic = "force-dynamic";

/**
 * GET /api/bus/[routeId]
 * Fetch real-time bus locations for a specific route ID.
 */
export const GET = createApiHandler<RawBusLocation[]>({
    paramKey: "routeId",
    cacheKey: (id, ctx) => {
        const cityCode = ApiValidators.resolveCityCode(ctx.searchParams.get("cityCode"));
        return `bus:${cityCode}:${id}`;
    },
    fetcher: async (id, ctx) => {
        const cityCode = ApiValidators.resolveCityCode(ctx.searchParams.get("cityCode"));
        await warmRouteWindowResources(cityCode);
        return fetchBusLocations(id, {cityCode});
    },
    ttl: (id, ctx) => {
        const cityCode = ApiValidators.resolveCityCode(ctx.searchParams.get("cityCode"));
        return getAdaptiveTtlSeconds(id, 8, 15, cityCode);
    },
    resolveMeta: (id, ctx, result) => {
        if (result.data && result.data.length > 0) {
            return {inService: true};
        }
        const cityCode = ApiValidators.resolveCityCode(ctx.searchParams.get("cityCode"));
        return getClientPollHint([id], cityCode);
    },
    resolveCacheControl: (result) => {
        if (result.meta?.degraded) return "no-store";
        if (result.meta?.inService === false) return OUT_OF_SERVICE_CACHE_CONTROL_HEADER;
        return LIVE_BUS_CACHE_CONTROL_HEADER;
    },
    cacheOptions: LIVE_BUS_CACHE_OPTIONS,
    errorMessage: "Failed to fetch bus data",
    cacheControl: LIVE_BUS_CACHE_CONTROL_HEADER,
    loggerPrefix: "/bus",
    validate: ApiValidators.isValidRouteId,
});
