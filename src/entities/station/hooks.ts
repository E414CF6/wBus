"use client";

import {useCallback, useMemo} from "react";
import useSWR from "swr";

import {getCachedPolylineSync, getCachedRouteInfoSync} from "@entities/route/api";
import type {BusStop, BusStopArrival, FavoriteStop, NearbyStop} from "@entities/station/types";
import type {CachedData} from "@shared/cache/types";
import {CacheManager} from "@shared/cache/CacheManager";
import {idbGet, idbSet} from "@shared/cache/browser";
import {getFavoriteStopsStorageKey, STORAGE_KEYS} from "@shared/config/env";
import {triggerHaptic} from "@shared/utils/haptics";
import {useSyncedLocalStorage} from "@shared/utils/useSyncedLocalStorage";

import {UI_TEXT} from "@shared/config/locale";

const ROUTE_STOPS_TTL_MS = 24 * 60 * 60 * 1000;

// Keep routeStops in L1 memory + async IndexedDB instead of duplicating stops in synchronous localStorage
const routeStopsCache = new CacheManager<BusStop[]>({
    maxSize: 150,
    ttlMs: ROUTE_STOPS_TTL_MS,
});

function deriveStopsFromCachedPolylines(routeName: string, cityCode: string): BusStop[] | null {
    const routeInfo = getCachedRouteInfoSync(routeName, cityCode);
    if (!routeInfo || !routeInfo.vehicleRouteIds?.length) return null;

    const allStops: BusStop[] = [];
    for (const rId of routeInfo.vehicleRouteIds) {
        const poly = getCachedPolylineSync(rId, cityCode);
        if (poly && Array.isArray(poly.stops) && poly.stops.length > 0) {
            for (const s of poly.stops) {
                allStops.push({
                    nodeid: s.id,
                    nodenm: s.name,
                    nodeno: s.nodeno ?? 0,
                    nodeord: s.ord,
                    gpslati: s.lat ?? 0,
                    gpslong: s.lon ?? 0,
                    updowncd: s.ud,
                });
            }
        }
    }

    if (allStops.length === 0) return null;
    allStops.sort((a, b) => Number(a.nodeord || 0) - Number(b.nodeord || 0));
    return allStops;
}

// Fetcher for route stops with L1 memory -> IndexedDB -> polyline derivation -> API
const fetchRouteStops = async (routeName: string, cityCode: string): Promise<BusStop[]> => {
    const cacheKey = `${cityCode}:${routeName}`;
    return routeStopsCache.getOrFetch(cacheKey, async () => {
        const idbKey = `${STORAGE_KEYS.ROUTE_STOPS_PREFIX}${cacheKey}`;
        const idbCached = await idbGet<BusStop[]>(idbKey);
        if (idbCached && idbCached.length > 0) {
            return idbCached;
        }

        const derived = deriveStopsFromCachedPolylines(routeName, cityCode);
        if (derived && derived.length > 0) {
            void idbSet(idbKey, derived, ROUTE_STOPS_TTL_MS);
            return derived;
        }

        const url =
            cityCode === "32020"
                ? `/api/route-stops/${encodeURIComponent(routeName)}`
                : `/api/route-stops/${encodeURIComponent(routeName)}?cityCode=${cityCode}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error("Failed to fetch stops");
        const data = await res.json();
        const stops = (data.data ?? []) as BusStop[];
        if (stops.length > 0) {
            void idbSet(idbKey, stops, ROUTE_STOPS_TTL_MS);
        }
        return stops;
    });
};

// useBusStop (stops for a specific route)
export function useBusStop(routeName: string, cityCode = "32020"): BusStop[] {
    const swrKey = routeName ? `route-stops:${cityCode}:${routeName}` : null;
    const syncCached = useMemo(() => {
        if (!routeName) return [];
        const cached = routeStopsCache.get(`${cityCode}:${routeName}`);
        if (cached && cached.length > 0) return cached;
        return deriveStopsFromCachedPolylines(routeName, cityCode) ?? [];
    }, [routeName, cityCode]);

    const {data: stops} = useSWR<BusStop[]>(
        swrKey,
        () => fetchRouteStops(routeName, cityCode),
        {
            revalidateOnFocus: false, // Stops are static
            dedupingInterval: 300000,
            fallbackData: syncCached,
        }
    );

    return stops ?? syncCached;
}

// useBusArrivalInfo
const arrivalFetcher = async (url: string): Promise<CachedData<BusStopArrival[]>> => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
};

const EMPTY_ARRIVAL_LIST: BusStopArrival[] = [];

export function useBusArrivalInfo(busStopId: string | null, cityCode: string = "32020") {
    const trimmedId = busStopId?.trim() ?? "";
    const swrUrl = trimmedId
        ? `/api/bus-arrival/${encodeURIComponent(trimmedId)}?cityCode=${encodeURIComponent(cityCode)}`
        : null;

    const {
        data, error, isLoading, isValidating, mutate
    } = useSWR<CachedData<BusStopArrival[]>>(swrUrl, arrivalFetcher, {
        refreshInterval: 10000, revalidateOnFocus: true, dedupingInterval: 4000,
    });

    return useMemo(() => ({
        data: data?.data ?? EMPTY_ARRIVAL_LIST,
        loading: isLoading,
        isValidating,
        error: error ? UI_TEXT.ERROR.NO_ARRIVAL_INFO : null,
        isDegraded: Boolean(data?.meta?.degraded || error),
        lastUpdated: data?.timestamp ?? null,
        ageMs: data?.meta?.ageMs ?? 0,
        refresh: () => void mutate(),
    }), [data, isLoading, isValidating, error, mutate]);
}

// useNearbyStops (spatial proximity stops near map viewport center)
const nearbyStopsFetcher = async (url: string): Promise<NearbyStop[]> => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    return (json?.data ?? []) as NearbyStop[];
};

const EMPTY_NEARBY_STOPS: NearbyStop[] = [];

export function useNearbyStops(lat: number | null, lng: number | null, enabled: boolean = true, limit: number = 30) {
    // Round to ~100m grid to maximize cache hit rate and prevent excessive fetches while panning slightly
    const roundedLat = lat !== null ? Number(lat.toFixed(3)) : null;
    const roundedLng = lng !== null ? Number(lng.toFixed(3)) : null;

    const swrUrl =
        enabled && roundedLat !== null && roundedLng !== null
            ? `/api/stops/nearby?lat=${roundedLat}&lng=${roundedLng}&limit=${limit}`
            : null;

    const {data, isLoading, error} = useSWR<NearbyStop[]>(swrUrl, nearbyStopsFetcher, {
        revalidateOnFocus: false,
        revalidateIfStale: false,
        dedupingInterval: 60000,
        keepPreviousData: true,
    });

    return {
        nearbyStops: data ?? EMPTY_NEARBY_STOPS,
        isLoading,
        error,
    };
}

// Custom event name for syncing favorite stops across components in the same tab
const FAVORITE_STOPS_SYNC_EVENT = "wbus:favorite-stops-updated";
const EMPTY_FAVORITE_STOPS: FavoriteStop[] = [];

function parseFavoriteStops(raw: string | null): FavoriteStop[] {
    if (!raw) return EMPTY_FAVORITE_STOPS;
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : EMPTY_FAVORITE_STOPS;
    } catch {
        return EMPTY_FAVORITE_STOPS;
    }
}

export function useFavoriteStops(cityCode: string = "32020") {
    const storageKey = getFavoriteStopsStorageKey(cityCode);

    const {value: favoriteStops, setValue: setFavoriteStops} = useSyncedLocalStorage<FavoriteStop[]>({
        storageKey,
        syncEventName: FAVORITE_STOPS_SYNC_EVENT,
        defaultValue: EMPTY_FAVORITE_STOPS,
        parse: parseFavoriteStops,
    });

    const isFavoriteStop = useCallback(
        (nodeid: string) => favoriteStops.some((s) => s.nodeid === nodeid),
        [favoriteStops]
    );

    const toggleFavoriteStop = useCallback(
        (stop: BusStop) => {
            if (typeof window === "undefined") return;
            let existed = false;
            setFavoriteStops((current) => {
                existed = current.some((s) => s.nodeid === stop.nodeid);
                return existed
                    ? current.filter((s) => s.nodeid !== stop.nodeid)
                    : [
                        {
                            nodeid: stop.nodeid,
                            nodenm: stop.nodenm,
                            nodeno: stop.nodeno ?? "",
                            gpslati: stop.gpslati,
                            gpslong: stop.gpslong,
                            cityCode,
                        },
                        ...current,
                    ].slice(0, 20);
            });
            triggerHaptic(existed ? "light" : "medium");
        },
        [cityCode, setFavoriteStops]
    );

    return {
        favoriteStops,
        isFavoriteStop,
        toggleFavoriteStop,
    };
}
