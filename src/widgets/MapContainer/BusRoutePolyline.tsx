"use client";

import type {buildSegmentedRouteGeoJson} from "@entities/route/polylineService";
import {MAP_SETTINGS} from "@shared/config/env";
import {isDesktopViewport} from "@shared/ui/useIsDesktop";
import {useAppMapContext} from "@shared/context/AppMapContext";
import {useAppSettings} from "@shared/context/AppSettingsContext";
import {useTheme} from "next-themes";
import {useEffect, useMemo, useRef, useState} from "react";
import {Layer, Source} from "react-map-gl/maplibre";
import {ensureRouteChevronImage, findFirstLabelLayerId, ROUTE_CHEVRON_IMAGE_ID,} from "./lib/routeLayerUtils";

export interface BusRoutePolylineProps {
    activeGeoJson: ReturnType<typeof buildSegmentedRouteGeoJson>;
    bbox: [[number, number], [number, number]] | null;
    hasValidRoutes: boolean;
}

export default function BusRoutePolyline({
                                             activeGeoJson,
                                             bbox,
                                             hasValidRoutes,
                                         }: BusRoutePolylineProps) {
    const {map} = useAppMapContext();
    const {settings} = useAppSettings();
    const {resolvedTheme} = useTheme();
    const isDark = resolvedTheme === "dark";

    const lastBoundsKeyRef = useRef<string | null>(null);
    const needsVisibleFitRef = useRef(false);
    const [beforeLabelLayerId, setBeforeLabelLayerId] = useState<string | undefined>(undefined);
    const [hasChevronImage, setHasChevronImage] = useState(false);

    // Sync route chevron icon & label-below insertion layer across initial load and theme switches
    useEffect(() => {
        if (!map) return;

        const mapInstance = map.getMap();
        const syncStyleHooks = () => {
            const chevronOk = ensureRouteChevronImage(mapInstance);
            setHasChevronImage(chevronOk);

            const styleLayers = mapInstance.getStyle()?.layers;
            const firstLabel = findFirstLabelLayerId(styleLayers);
            setBeforeLabelLayerId(firstLabel);
        };

        if (mapInstance.isStyleLoaded()) {
            syncStyleHooks();
        }

        mapInstance.on("style.load", syncStyleHooks);
        mapInstance.on("styledata", syncStyleHooks);
        return () => {
            mapInstance.off("style.load", syncStyleHooks);
            mapInstance.off("styledata", syncStyleHooks);
        };
    }, [map, resolvedTheme]);

    // Fit map to bounds of routes with safe asymmetric padding for floating UI elements
    const fitToRouteBounds = useMemo(() => {
        return () => {
            if (!map || !bbox) return;
            const container = map.getContainer();
            if (container.clientWidth === 0 || container.clientHeight === 0) {
                needsVisibleFitRef.current = true;
                return;
            }

            const [[s, w], [n, e]] = bbox;
            const isCompact = typeof window !== "undefined" && window.innerWidth < 640;
            const isDesktop = isDesktopViewport();
            needsVisibleFitRef.current = false;
            map.resize();
            map.fitBounds(
                [
                    [w, s],
                    [e, n],
                ],
                {
                    padding: {
                        top: isCompact ? 196 : 188,
                        bottom: isCompact ? 124 : 116,
                        left: isCompact ? 56 : isDesktop ? 440 : 64,
                        right: isCompact ? 76 : 84,
                    },
                    duration: settings.reduceMotion ? 0 : MAP_SETTINGS.ANIMATION.FLY_TO_MS,
                }
            );
        };
    }, [map, bbox, settings.reduceMotion]);

    useEffect(() => {
        if (!map || !bbox) return;

        const key = bbox.flat().join(",");
        if (lastBoundsKeyRef.current === key) return;
        lastBoundsKeyRef.current = key;

        if (!settings.autoFitRouteBounds) return;
        fitToRouteBounds();
    }, [map, bbox, fitToRouteBounds, settings.autoFitRouteBounds]);

    // The map is mounted while the timetable view is hidden. Re-fit after its
    // container gets a real size instead of fitting against a zero-sized canvas.
    useEffect(() => {
        if (!map || !bbox || typeof ResizeObserver === "undefined") return;

        const container = map.getContainer();
        const observer = new ResizeObserver(() => {
            if (
                needsVisibleFitRef.current &&
                container.clientWidth > 0 &&
                container.clientHeight > 0
            ) {
                map.resize();
                fitToRouteBounds();
            }
        });
        observer.observe(container);

        return () => observer.disconnect();
    }, [map, bbox, fitToRouteBounds]);

    if (!hasValidRoutes || !activeGeoJson) return null;

    // Theme-adaptive colors
    const casingColor = isDark ? "#090d16" : "#ffffff";
    const casingOpacity = isDark ? 0.92 : 0.95;

    return (
        <Source id="active-routes-polyline" type="geojson" data={activeGeoJson}>
            {/* Outline casing for crisp contrast against map tiles */}
            <Layer
                id="polyline-active-casing"
                type="line"
                beforeId={beforeLabelLayerId}
                paint={{
                    "line-color": casingColor,
                    "line-width": [
                        "interpolate",
                        ["exponential", 1.4],
                        ["zoom"],
                        10, 4,
                        13, 6.5,
                        15, 9.2,
                        18, 14.5,
                    ],
                    "line-opacity": casingOpacity,
                    "line-offset": [
                        "interpolate",
                        ["linear"],
                        ["zoom"],
                        12, 0,
                        14, 1.5,
                        16, 2.5,
                        18, 4,
                    ],
                }}
                layout={{
                    "line-cap": "round",
                    "line-join": "round",
                }}
            />
            {/* Main bus route polyline layer with color driven by segment property */}
            <Layer
                id="polyline-active-layer"
                type="line"
                beforeId={beforeLabelLayerId}
                paint={{
                    "line-color": ["get", "color"] as unknown as string,
                    "line-width": [
                        "interpolate",
                        ["exponential", 1.4],
                        ["zoom"],
                        10, 2.2,
                        13, 4.2,
                        15, 6,
                        18, 9.6,
                    ],
                    "line-opacity": 0.96,
                    "line-offset": [
                        "interpolate",
                        ["linear"],
                        ["zoom"],
                        12, 0,
                        14, 1.5,
                        16, 2.5,
                        18, 4,
                    ],
                }}
                layout={{
                    "line-cap": "round",
                    "line-join": "round",
                }}
            />
            {/* Crisp directional chevrons embedded inside the route line */}
            {hasChevronImage && (
                <Layer
                    id="polyline-active-arrows"
                    type="symbol"
                    beforeId={beforeLabelLayerId}
                    filter={["has", "direction"]}
                    layout={{
                        "symbol-placement": "line",
                        "symbol-spacing": 120,
                        "icon-image": ROUTE_CHEVRON_IMAGE_ID,
                        "icon-size": [
                            "interpolate",
                            ["linear"],
                            ["zoom"],
                            10, 0.35,
                            13, 0.55,
                            15, 0.72,
                            18, 0.95,
                        ],
                        "icon-offset": [
                            "interpolate",
                            ["linear"],
                            ["zoom"],
                            12, ["literal", [0, 0]],
                            14, ["literal", [0, 2.2]],
                            16, ["literal", [0, 3.2]],
                            18, ["literal", [0, 4.2]],
                        ],
                        "icon-keep-upright": false,
                        "icon-rotation-alignment": "map",
                        "icon-allow-overlap": false,
                        "icon-ignore-placement": false,
                        "symbol-avoid-edges": true,
                    }}
                    paint={{
                        "icon-opacity": 0.92,
                    }}
                />
            )}
        </Source>
    );
}
