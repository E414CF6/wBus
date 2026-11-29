"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import {getMapStyleUrl, getMaxCanvasSize} from "@features/map-view/getMapData";
import {createMapViewFromMap, getInitialMapView, saveMapView} from "@features/map-view/MapViewStorage";
import {
    applyMapDetailSettings,
    extractMapPoiFromFeature,
    getExistingInteractivePoiLayers,
    isLayerGroupHit,
    type SelectedMapPoi,
} from "./lib/poiLayerUtils";
import {STOP_INTERACTIVE_LAYER_IDS} from "./lib/stopLayerUtils";

import {MAP_SETTINGS} from "@shared/config/env";
import {UI_TEXT} from "@shared/config/locale";
import {readSettingsFromBrowser} from "@shared/config/settingsCookie";
import {useAppMapContext} from "@shared/context/AppMapContext";
import {useAppSettings} from "@shared/context/AppSettingsContext";
import {useCityContext} from "@entities/city";

import * as maplibregl from "maplibre-gl";
import {setWorkerUrl} from "maplibre-gl";
import {AlertCircle, AlertTriangle, Navigation} from "lucide-react";
import {useTheme} from "next-themes";
import React, {useCallback, useEffect, useMemo, useRef, useState} from "react";
import MapGL, {AttributionControl, GeolocateControl, MapRef, Marker, NavigationControl} from "react-map-gl/maplibre";

// Set MapLibre GL JS v6 Web Worker path to locally served static asset
if (typeof window !== "undefined") {
    setWorkerUrl("/workers/maplibre-gl-worker.mjs");
}

// ----------------------------------------------------------------------
// Types
// ----------------------------------------------------------------------

interface MapProps {
    /** Callback fired once when the map base layer is fully loaded */
    onReady?: () => void;
    /** When true, map clicks place a wiki pin instead of closing popups */
    isPinPlacementMode?: boolean;
    /** Callback fired when clicking the map in pin placement mode */
    onPinPlacementClick?: (coords: { lat: number; lng: number }) => void;
    /** Callback fired when clicking a base-map POI (station, school, hospital, park, cafe, etc.) */
    onSelectMapPoi?: (poi: SelectedMapPoi) => void;
    /** Currently selected base-map POI for map highlight marker */
    selectedMapPoi?: SelectedMapPoi | null;
    /** Content to render inside the map (route layers, markers, etc.) */
    children?: React.ReactNode;
}

interface LocationToastState {
    message: string;
    type: "warning" | "error" | "info";
}

// ----------------------------------------------------------------------
// Main Component
// ----------------------------------------------------------------------

export default function Map({
                                onReady,
                                isPinPlacementMode = false,
                                onPinPlacementClick,
                                onSelectMapPoi,
                                selectedMapPoi = null,
                                children,
                            }: MapProps) {
    const mapRef = useRef<MapRef>(null);
    const {setMap} = useAppMapContext();
    const {settings} = useAppSettings();
    const readyOnceRef = useRef(false);
    const poiHoveredRef = useRef(false);
    const {resolvedTheme} = useTheme();

    const [locationToast, setLocationToast] = useState<LocationToastState | null>(null);
    const toastTimerRef = useRef<NodeJS.Timeout | null>(null);

    // Load saved view state (center/zoom) or default from config
    const initialView = useMemo(
        () => getInitialMapView(readSettingsFromBrowser().rememberMapView),
        []
    );
    const mapStyleUrl = useMemo(() => getMapStyleUrl(resolvedTheme), [resolvedTheme]);
    const maxCanvasSize = useMemo(() => getMaxCanvasSize(), []);

    const showLocationToast = useCallback((message: string, type: "warning" | "error" | "info" = "info") => {
        if (toastTimerRef.current) {
            clearTimeout(toastTimerRef.current);
        }
        setLocationToast({message, type});
        toastTimerRef.current = setTimeout(() => {
            setLocationToast(null);
        }, 4000);
    }, []);

    const handleLoad = useCallback(() => {
        if (readyOnceRef.current) return;
        readyOnceRef.current = true;

        if (mapRef.current) {
            setMap(mapRef.current);
            applyMapDetailSettings(mapRef.current.getMap(), {
                poiDisplayMode: settings.poiDisplayMode,
                show3dBuildings: settings.show3dBuildings,
            });
        }

        onReady?.();
    }, [onReady, setMap, settings.poiDisplayMode, settings.show3dBuildings]);

    const handleError = useCallback((e: unknown) => {
        const errDetail = (e as { error?: Error })?.error?.message || (e as { error?: Error })?.error || e;
        console.warn("[MapGL] Map error encountered, falling back to ready state:", errDetail);
        if (!readyOnceRef.current) {
            setTimeout(() => {
                handleLoad();
            }, 0);
        }
    }, [handleLoad]);

    const {handleViewportChange, isAutoDetectEnabled} = useCityContext();
    const viewportDebounceTimerRef = useRef<NodeJS.Timeout | null>(null);

    const handleMoveEnd = useCallback(() => {
        if (!mapRef.current) return;
        if (settings.rememberMapView) {
            saveMapView(createMapViewFromMap(mapRef.current));
        }

        if (isAutoDetectEnabled) {
            if (viewportDebounceTimerRef.current) {
                clearTimeout(viewportDebounceTimerRef.current);
            }
            viewportDebounceTimerRef.current = setTimeout(() => {
                if (!mapRef.current) return;
                const center = mapRef.current.getCenter();
                const zoom = mapRef.current.getZoom();
                handleViewportChange(center.lat, center.lng, zoom);
            }, 350);
        }
    }, [handleViewportChange, isAutoDetectEnabled, settings.rememberMapView]);

    const handleGeolocateError = useCallback(
        (e: { code?: number; message?: string }) => {
            if (e?.code === 1) {
                // PERMISSION_DENIED
                showLocationToast(UI_TEXT.MAP.GEOLOCATE_PERMISSION_DENIED, "error");
            } else {
                showLocationToast(UI_TEXT.MAP.GEOLOCATE_UNAVAILABLE, "warning");
            }
        },
        [showLocationToast]
    );

    const handleOutOfMaxBounds = useCallback(() => {
        showLocationToast(UI_TEXT.MAP.GEOLOCATE_OUT_OF_BOUNDS, "warning");
    }, [showLocationToast]);

    // Keep base-map POI density & 3D building visibility synced across settings & theme switches
    useEffect(() => {
        const mapInstance = mapRef.current?.getMap();
        if (!mapInstance) return;

        const syncMapDetails = () => {
            applyMapDetailSettings(mapInstance, {
                poiDisplayMode: settings.poiDisplayMode,
                show3dBuildings: settings.show3dBuildings,
            });
        };

        if (mapInstance.isStyleLoaded()) {
            syncMapDetails();
        }
        mapInstance.on("style.load", syncMapDetails);
        return () => {
            mapInstance.off("style.load", syncMapDetails);
        };
    }, [settings.poiDisplayMode, settings.show3dBuildings, resolvedTheme]);

    // Safety timeout in case onLoad is delayed or interrupted
    useEffect(() => {
        const timer = setTimeout(() => {
            handleLoad();
        }, 3000);
        return () => clearTimeout(timer);
    }, [handleLoad]);

    // Cleanup map context, toast timer, and viewport debounce timer on unmounting
    useEffect(() => {
        return () => {
            setMap(null);
            if (toastTimerRef.current) {
                clearTimeout(toastTimerRef.current);
            }
            if (viewportDebounceTimerRef.current) {
                clearTimeout(viewportDebounceTimerRef.current);
            }
        };
    }, [setMap]);

    // Set Korean title / aria-label on the GeolocateControl & NavigationControl buttons
    useEffect(() => {
        const updateControlAriaLabels = () => {
            const geolocateBtn = document.querySelector<HTMLButtonElement>(".maplibregl-ctrl-geolocate");
            if (geolocateBtn) {
                geolocateBtn.setAttribute("title", UI_TEXT.MAP.GEOLOCATE_TITLE);
                geolocateBtn.setAttribute("aria-label", UI_TEXT.MAP.GEOLOCATE_TITLE);
            }
            const zoomInBtn = document.querySelector<HTMLButtonElement>(".maplibregl-ctrl-zoom-in");
            if (zoomInBtn) {
                zoomInBtn.setAttribute("title", UI_TEXT.MAP.ZOOM_IN_TITLE);
                zoomInBtn.setAttribute("aria-label", UI_TEXT.MAP.ZOOM_IN_TITLE);
            }
            const zoomOutBtn = document.querySelector<HTMLButtonElement>(".maplibregl-ctrl-zoom-out");
            if (zoomOutBtn) {
                zoomOutBtn.setAttribute("title", UI_TEXT.MAP.ZOOM_OUT_TITLE);
                zoomOutBtn.setAttribute("aria-label", UI_TEXT.MAP.ZOOM_OUT_TITLE);
            }
            const compassBtn = document.querySelector<HTMLButtonElement>(".maplibregl-ctrl-compass");
            if (compassBtn) {
                compassBtn.setAttribute("title", UI_TEXT.MAP.COMPASS_TITLE);
                compassBtn.setAttribute("aria-label", UI_TEXT.MAP.COMPASS_TITLE);
            }
            const attribCtrl = document.querySelector<HTMLElement>(".maplibregl-ctrl-attrib.maplibregl-compact-show");
            if (attribCtrl) {
                attribCtrl.classList.remove("maplibregl-compact-show");
            }
        };
        updateControlAriaLabels();
        const timer = setTimeout(updateControlAriaLabels, 600);
        return () => clearTimeout(timer);
    }, []);

    return (
        <div className="absolute inset-0 w-full h-full overflow-hidden">
            <MapGL
                ref={mapRef}
                initialViewState={{
                    longitude: initialView.longitude,
                    latitude: initialView.latitude,
                    zoom: initialView.zoom,
                    bearing: initialView.bearing,
                }}
                onMoveEnd={handleMoveEnd}
                onLoad={handleLoad}
                onError={handleError}
                mapStyle={mapStyleUrl}
                mapLib={maplibregl}
                attributionControl={false}
                minZoom={MAP_SETTINGS.ZOOM.MIN}
                maxZoom={MAP_SETTINGS.ZOOM.MAX}
                maxBounds={[
                    MAP_SETTINGS.BOUNDS.MAX[0][0],
                    MAP_SETTINGS.BOUNDS.MAX[0][1],
                    MAP_SETTINGS.BOUNDS.MAX[1][0],
                    MAP_SETTINGS.BOUNDS.MAX[1][1],
                ]}
                maxCanvasSize={maxCanvasSize}
                style={{width: "100%", height: "100%", position: "absolute", inset: 0}}
                cursor={isPinPlacementMode ? "crosshair" : undefined}
                touchPitch={false}
                onMouseMove={(e) => {
                    if (isPinPlacementMode) return;
                    const mapInstance = mapRef.current?.getMap();
                    if (!mapInstance) return;

                    if (isLayerGroupHit(mapInstance, e.point, STOP_INTERACTIVE_LAYER_IDS)) {
                        poiHoveredRef.current = false;
                        return;
                    }

                    const poiLayers = getExistingInteractivePoiLayers(mapInstance);
                    const hasPoi = isLayerGroupHit(mapInstance, e.point, poiLayers);

                    if (hasPoi) {
                        poiHoveredRef.current = true;
                        mapInstance.getCanvas().style.cursor = "pointer";
                    } else if (poiHoveredRef.current) {
                        poiHoveredRef.current = false;
                        mapInstance.getCanvas().style.cursor = "";
                    }
                }}
                onClick={(e) => {
                    if (isPinPlacementMode && onPinPlacementClick) {
                        onPinPlacementClick({lat: e.lngLat.lat, lng: e.lngLat.lng});
                        return;
                    }
                    if (e.defaultPrevented) return;
                    if (typeof window !== "undefined") {
                        window.dispatchEvent(new CustomEvent("wbus:close-stop-popup"));
                        window.dispatchEvent(new CustomEvent("wbus:close-timetable"));
                        window.dispatchEvent(new CustomEvent("wbus:deselect-stop"));
                    }

                    const mapInstance = mapRef.current?.getMap();
                    if (!mapInstance || !onSelectMapPoi) return;
                    if (isLayerGroupHit(mapInstance, e.point, STOP_INTERACTIVE_LAYER_IDS)) return;

                    const poiLayers = getExistingInteractivePoiLayers(mapInstance);
                    if (poiLayers.length === 0) return;

                    const features = mapInstance.queryRenderedFeatures(e.point, {layers: poiLayers});
                    for (const feature of features) {
                        const poi = extractMapPoiFromFeature(feature, {
                            lat: e.lngLat.lat,
                            lng: e.lngLat.lng,
                        });
                        if (poi) {
                            onSelectMapPoi(poi);
                            mapInstance.easeTo({
                                center: [poi.lng, poi.lat],
                                offset: [0, -110],
                                duration: 350,
                            });
                            break;
                        }
                    }
                }}
            >
                {selectedMapPoi && (
                    <Marker
                        longitude={selectedMapPoi.lng}
                        latitude={selectedMapPoi.lat}
                        anchor="center"
                    >
                        <div className="relative flex items-center justify-center pointer-events-none">
                            <span className="absolute h-8 w-8 rounded-full bg-blue-500/25 animate-ping"/>
                            <span className="h-4 w-4 rounded-full bg-blue-600 border-2 border-white shadow-md"/>
                        </div>
                    </Marker>
                )}
                <GeolocateControl
                    position="top-right"
                    positionOptions={{
                        enableHighAccuracy: true,
                        timeout: 8000,
                    }}
                    fitBoundsOptions={{
                        maxZoom: 16,
                    }}
                    trackUserLocation={true}
                    showUserLocation={true}
                    showAccuracyCircle={true}
                    onError={handleGeolocateError}
                    onOutOfMaxBounds={handleOutOfMaxBounds}
                />
                {settings.showMapControls && (
                    <NavigationControl
                        position="top-right"
                        showCompass={true}
                        visualizePitch={true}
                    />
                )}
                <AttributionControl compact={true} position="bottom-right"/>
                {children}
            </MapGL>

            {/* Location Toast Notification */}
            {locationToast && (
                <aside
                    role="status"
                    aria-live="polite"
                    className={`absolute bottom-24 left-1/2 lg:left-[calc(50%+200px)] xl:left-[calc(50%+218px)] -translate-x-1/2 z-40 flex items-center gap-2 px-4 py-2.5 rounded-full shadow-lg border backdrop-blur-2xl text-xs sm:text-sm font-bold tracking-tight animate-fadeIn select-none pointer-events-auto transition-all max-w-[calc(100vw-2rem)] ${
                        locationToast.type === "error"
                            ? "bg-rose-500/95 dark:bg-rose-600/95 text-white border-rose-400/30 shadow-rose-500/25"
                            : locationToast.type === "warning"
                                ? "bg-amber-500/95 dark:bg-amber-600/95 text-white border-amber-400/30 shadow-amber-500/25"
                                : "bg-slate-900/90 dark:bg-white/90 text-white dark:text-slate-900 border-black/10 dark:border-white/20 shadow-black/20"
                    }`}
                >
                    {locationToast.type === "error" && <AlertCircle className="w-4 h-4 shrink-0"/>}
                    {locationToast.type === "warning" && <AlertTriangle className="w-4 h-4 shrink-0"/>}
                    {locationToast.type === "info" && <Navigation className="w-4 h-4 shrink-0"/>}
                    <span className="whitespace-nowrap">{locationToast.message}</span>
                </aside>
            )}
        </div>
    );
}
