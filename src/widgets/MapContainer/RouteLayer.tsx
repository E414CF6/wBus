"use client";

import React, {memo, useMemo} from "react";
import {useCityContext} from "@entities/city";
import {filterRouteIdsByCity, isRouteAllowedInCity} from "@entities/city/routeBoundary";
import {buildSegmentedRouteGeoJson} from "@entities/route/polylineService";
import {getRouteMeta} from "@entities/route/routeMetadata";
import {useRoutePolylineData} from "@features/live-tracking";
import {useAppSettings} from "@shared/context/AppSettingsContext";
import type {DayMode} from "@shared/types/navigation";
import BusMarker from "./BusMarker";
import BusRoutePolyline from "./BusRoutePolyline";
import BusStopMarker from "./BusStopMarker";
import TimetablePinMarker from "./TimetablePinMarker";

// ----------------------------------------------------------------------
// Types
// ----------------------------------------------------------------------

interface RouteLayerProps {
    routeName: string;
    onRouteChange?: (routeName: string) => void;
    onOpenScheduleModal?: (docOrSubTab?: string, initialLocation?: "origin" | "dest") => void;
    enabled?: boolean;
    selectedVariantId?: string | null;
    cityCode?: string;
    dayMode?: DayMode;
    isTodayWeekendOrHoliday?: boolean;
    isPinPlacementMode?: boolean;
}

// ----------------------------------------------------------------------
// Component
// ----------------------------------------------------------------------

/**
 * Renders all map layers for a single route (markers, stops, and polyline).
 * Memoized to prevent re-rendering ALL routes when only one route's data updates.
 */
const RouteLayer = memo(({
                             routeName,
                             onRouteChange,
                             onOpenScheduleModal,
                             enabled = true,
                             selectedVariantId = null,
                             cityCode,
                             dayMode,
                             isTodayWeekendOrHoliday,
                             isPinPlacementMode = false,
                         }: RouteLayerProps) => {
    const {settings} = useAppSettings();
    const {currentCity} = useCityContext();
    const effectiveCityCode = cityCode || currentCity?.code || "32020";

    // Compute route polyline segmentation once and share between BusRoutePolyline and BusStopMarker
    const {routeInfo, polylineMap, activeRouteId} = useRoutePolylineData(routeName, enabled, effectiveCityCode);
    const rawRouteIds = useMemo(() => routeInfo?.vehicleRouteIds ?? [], [routeInfo?.vehicleRouteIds]);
    const routeIds = useMemo(() => filterRouteIdsByCity(effectiveCityCode, rawRouteIds), [rawRouteIds, effectiveCityCode]);

    const routeMainColor = useMemo(
        () => getRouteMeta(routeName, effectiveCityCode).colorTheme.main,
        [routeName, effectiveCityCode]
    );

    const validRouteIds = useMemo(() => {
        const available = routeIds.filter((id) => {
            if (!isRouteAllowedInCity(effectiveCityCode, id)) return false;
            const data = polylineMap.get(id);
            return data && (data.upPolyline.length > 0 || data.downPolyline.length > 0);
        });

        // If a specific variant is selected and available, render only that variant's polyline & stop colors
        if (selectedVariantId && selectedVariantId !== "all") {
            if (available.includes(selectedVariantId) || polylineMap.has(selectedVariantId)) {
                return [selectedVariantId];
            }
        }

        if (available.length > 0) return available;
        if (activeRouteId && polylineMap.has(activeRouteId)) {
            if (!isRouteAllowedInCity(effectiveCityCode, activeRouteId)) return [];
            const data = polylineMap.get(activeRouteId);
            if (data && (data.upPolyline.length > 0 || data.downPolyline.length > 0)) {
                return [activeRouteId];
            }
        }
        return routeIds.slice(0, 1);
    }, [routeIds, polylineMap, activeRouteId, selectedVariantId, effectiveCityCode]);

    const bbox = useMemo(() => {
        let minLat = Infinity,
            minLng = Infinity,
            maxLat = -Infinity,
            maxLng = -Infinity;
        let hasBounds = false;
        for (const id of validRouteIds) {
            const data = polylineMap.get(id);
            if (data?.bbox) {
                const [[s, w], [n, e]] = data.bbox;
                minLat = Math.min(minLat, s);
                minLng = Math.min(minLng, w);
                maxLat = Math.max(maxLat, n);
                maxLng = Math.max(maxLng, e);
                hasBounds = true;
            }
        }
        return hasBounds
            ? ([[minLat, minLng], [maxLat, maxLng]] as [[number, number], [number, number]])
            : null;
    }, [validRouteIds, polylineMap]);

    const activeGeoJson = useMemo(
        () => buildSegmentedRouteGeoJson(validRouteIds, polylineMap, routeMainColor),
        [validRouteIds, polylineMap, routeMainColor]
    );

    return (<>
        <BusMarker routeName={routeName} enabled={enabled} cityCode={effectiveCityCode}/>
        <BusStopMarker
            key={effectiveCityCode}
            routeName={routeName}
            onRouteChange={onRouteChange}
            enabled={enabled}
            cityCode={effectiveCityCode}
            showNearbyStops={settings.showNearbyStops}
            showStopLabels={settings.showStopLabels}
            isInteractionDisabled={isPinPlacementMode}
            activeGeoJson={activeGeoJson}
            routeMainColor={routeMainColor}
        />
        {settings.showTimetablePins && (
            <TimetablePinMarker
                routeName={routeName}
                cityCode={effectiveCityCode}
                onOpenScheduleModal={onOpenScheduleModal}
                enabled={enabled}
                dayMode={dayMode}
                isTodayWeekendOrHoliday={isTodayWeekendOrHoliday}
            />
        )}
        <BusRoutePolyline
            activeGeoJson={activeGeoJson}
            bbox={bbox}
            hasValidRoutes={validRouteIds.length > 0}
        />
    </>);
}, (prev, next) => {
    return (
        prev.routeName === next.routeName &&
        prev.onRouteChange === next.onRouteChange &&
        prev.onOpenScheduleModal === next.onOpenScheduleModal &&
        prev.enabled === next.enabled &&
        prev.selectedVariantId === next.selectedVariantId &&
        prev.cityCode === next.cityCode &&
        prev.dayMode === next.dayMode &&
        prev.isTodayWeekendOrHoliday === next.isTodayWeekendOrHoliday &&
        prev.isPinPlacementMode === next.isPinPlacementMode
    );
});

RouteLayer.displayName = "RouteLayer";

export default RouteLayer;

