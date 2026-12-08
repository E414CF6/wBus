import type {BusDataError, BusItem} from "@entities/bus/types";
import {filterRouteIdsByCity} from "@entities/city";
import {useRouteInfo} from "@entities/route/hooks";
import type {RouteInfo} from "@entities/route/types";

import {useBusDirection} from "./useBusDirection";
import {type LiveConnectionStatus, useBusLocationData} from "./useBusLocation";

import {type BusPolylineSet, getFallbackPolylines, useBusPolylineMap} from "./usePolyline";

import {useMemo} from "react";

interface UseLiveBusListResult {
    routeInfo: RouteInfo | null;
    routeIds: string[];
    busList: BusItem[];
    getDirection: ReturnType<typeof useBusDirection>;
    connectionStatus: LiveConnectionStatus;
    hasFetched: boolean;
    error: BusDataError;
    lastUpdated: number | null;
    serverAgeMs: number | null;
    isDegraded: boolean;
    reconnect: () => void;
}

interface UseBusData extends Omit<UseLiveBusListResult, "routeIds"> {
    polylineMap: Map<string, BusPolylineSet>;
    fallbackPolylines: BusPolylineSet;
    activeRouteId: string | null;
}

/**
 * Fetches live bus telemetry and direction resolver for a route without loading polylines.
 */
export function useLiveBusList(
    routeName: string,
    enabled: boolean = true,
    cityCode: string = "32020"
): UseLiveBusListResult {
    const routeInfo = useRouteInfo(routeName, enabled, cityCode);
    const routeIds = useMemo(() => {
        const ids = routeInfo?.vehicleRouteIds ?? (routeName ? [routeName] : []);
        return filterRouteIdsByCity(cityCode, ids);
    }, [routeInfo?.vehicleRouteIds, routeName, cityCode]);
    const activeRouteIds = useMemo(() => (enabled ? routeIds : []), [enabled, routeIds]);
    const {
        data: busList, connectionStatus, hasFetched, error, lastUpdated, serverAgeMs, isDegraded, reconnect
    } = useBusLocationData(activeRouteIds, cityCode, {routeName, enabled});
    const getDirection = useBusDirection(routeName, cityCode);

    return useMemo(
        () => ({
            routeInfo: routeInfo ?? null,
            routeIds,
            busList,
            getDirection,
            connectionStatus,
            hasFetched,
            error,
            lastUpdated,
            serverAgeMs,
            isDegraded,
            reconnect,
        }),
        [routeInfo, routeIds, busList, getDirection, connectionStatus, hasFetched, error, lastUpdated, serverAgeMs, isDegraded, reconnect]
    );
}

/**
 * Custom hook that aggregates all bus-related data for a given route.
 * Now uses routeId-based API for more efficient data fetching.
 * @param routeName - The name of the route (e.g., "30", "34")
 * @param enabled - Whether to enable fetching data for this route
 * @param cityCode - The city code (default: "32020" for Wonju)
 * @returns An object containing all bus data for the route
 */
export function useBusData(routeName: string, enabled: boolean = true, cityCode: string = "32020"): UseBusData {
    const {
        routeInfo,
        busList,
        getDirection,
        connectionStatus,
        hasFetched,
        error,
        lastUpdated,
        serverAgeMs,
        isDegraded,
        reconnect,
    } = useLiveBusList(routeName, enabled, cityCode);
    const routeIds = useMemo(() => {
        const ids = routeInfo?.vehicleRouteIds ?? [];
        return filterRouteIdsByCity(cityCode, ids);
    }, [routeInfo?.vehicleRouteIds, cityCode]);

    const activeRouteId = useMemo(() => {
        const liveRouteId = busList.find((bus) => bus.routeid)?.routeid;
        return liveRouteId ?? routeIds[0] ?? null;
    }, [busList, routeIds]);

    const polylineMap = useBusPolylineMap(routeIds, cityCode);

    const fallbackPolylines = useMemo(() => getFallbackPolylines(polylineMap, activeRouteId), [polylineMap, activeRouteId]);

    return {
        routeInfo,
        busList,
        getDirection,
        polylineMap,
        fallbackPolylines,
        activeRouteId,
        connectionStatus,
        hasFetched,
        error,
        lastUpdated,
        serverAgeMs,
        isDegraded,
        reconnect,
    };
}
