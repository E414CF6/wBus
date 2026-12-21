"use client";

import dynamic from "next/dynamic";
import React, {useCallback, useEffect, useMemo, useState} from "react";

import {useBusRouteMap} from "@entities/route/hooks";
import {useCityContext, useCityFeatures} from "@entities/city";

import {useLiveBusList} from "@features/live-tracking/useBusData";
import {MapRouteHeader} from "@features/map-view/MapRouteHeader";
import {RouteScheduleModal} from "@features/map-view/RouteScheduleModal";
import {OnboardingModal} from "@features/onboarding";

import {useAppMapContext} from "@shared/context/AppMapContext";
import {useAppSettings} from "@shared/context/AppSettingsContext";
import {MapUIProvider, useMapUIActions, useMapUIState} from "@shared/context/MapUIContext";
import {isWeekend} from "@shared/utils/time";
import {markModalReplacing} from "@shared/ui";
import {isDesktopViewport} from "@shared/ui/useIsDesktop";
import {BottomNav} from "@widgets/BottomNav";
import {MapErrorBoundary} from "@widgets/MapContainer/ui/MapErrorBoundary";
import {MapPoiBottomSheet} from "@widgets/MapContainer/ui/MapPoiBottomSheet";
import type {SelectedMapPoi} from "@widgets/MapContainer/lib/poiLayerUtils";
import {useWikiPinWorkspace, WikiWorkspaceOverlay} from "@widgets/WikiWorkspace";
import {useAppNavigation} from "./hooks/useAppNavigation";
import {useGlobalShortcuts} from "./hooks/useGlobalShortcuts";

const MapView = dynamic(() => import("@widgets/MapContainer/Map"), {
    ssr: false,
});
const RouteLayer = dynamic(() => import("@widgets/MapContainer/RouteLayer"), {
    ssr: false,
});
const WikiPinMarker = dynamic(() => import("@widgets/MapContainer/WikiPinMarker"), {
    ssr: false,
});
const WikiPinPlacementOverlay = dynamic(
    () =>
        import("@widgets/MapContainer/WikiPinPlacementOverlay").then(
            (mod) => mod.WikiPinPlacementOverlay
        ),
    {ssr: false}
);
const YonseiTimetableWidget = dynamic(() => import("@widgets/YonseiTimetableWidget"), {
    ssr: false,
});

function LiveBusHeaderContainer({
                                    activeRoute,
                                    allRoutes,
                                    currentCityCode,
                                    selectedVariantId,
                                    onSelectRoute,
                                    onSelectVariant,
                                    onOpenScheduleModal,
                                    enabled,
                                }: {
    activeRoute: string;
    allRoutes: string[];
    currentCityCode: string;
    selectedVariantId: string | null;
    onSelectRoute: (route: string, cityCode?: string) => void;
    onSelectVariant: (variantId: string | null) => void;
    onOpenScheduleModal: (targetRouteOrDoc?: string, location?: "origin" | "dest") => void;
    enabled: boolean;
}) {
    const liveBusData = useLiveBusList(activeRoute, enabled, currentCityCode);
    return (
        <MapRouteHeader
            selectedRoute={activeRoute}
            onSelectRoute={onSelectRoute}
            runningBuses={liveBusData.busList}
            allRoutes={allRoutes}
            connectionStatus={liveBusData.connectionStatus}
            hasFetched={liveBusData.hasFetched}
            isDegraded={liveBusData.isDegraded}
            onReconnect={liveBusData.reconnect}
            selectedVariantId={selectedVariantId}
            onSelectVariant={onSelectVariant}
            onOpenScheduleModal={onOpenScheduleModal}
            enabled={enabled}
        />
    );
}

function LiveBusBottomNavContainer({
                                       activeRoute,
                                       allRoutes,
                                       currentCityCode,
                                       selectedVariantId,
                                       onSelectRoute,
                                       onSelectVariant,
                                       onOpenWikiPinList,
                                       onCancelAddWikiPin,
                                       isPinPlacementMode,
                                       isYonseiPage,
                                       onSwitchToMap,
                                       enabled,
                                   }: {
    activeRoute: string;
    allRoutes: string[];
    currentCityCode: string;
    selectedVariantId: string | null;
    onSelectRoute: (route: string) => void;
    onSelectVariant: (variantId: string | null) => void;
    onOpenWikiPinList: () => void;
    onCancelAddWikiPin: () => void;
    isPinPlacementMode: boolean;
    isYonseiPage: boolean;
    onSwitchToMap: () => void;
    enabled: boolean;
}) {
    const liveBusData = useLiveBusList(activeRoute, enabled, currentCityCode);
    return (
        <BottomNav
            allRoutes={allRoutes}
            selectedRoute={activeRoute}
            onSelectRoute={onSelectRoute}
            selectedVariantId={selectedVariantId}
            onSelectVariant={onSelectVariant}
            runningBuses={liveBusData.busList}
            getDirection={liveBusData.getDirection}
            connectionStatus={liveBusData.connectionStatus}
            hasFetched={liveBusData.hasFetched}
            lastUpdated={liveBusData.lastUpdated}
            onReconnect={liveBusData.reconnect}
            onOpenWikiPinList={onOpenWikiPinList}
            onCancelAddWikiPin={onCancelAddWikiPin}
            isPinPlacementMode={isPinPlacementMode}
            isYonseiPage={isYonseiPage}
            onSwitchToMap={onSwitchToMap}
        />
    );
}

function AppShellContent() {
    const {
        activeTab,
        dayMode,
        selectedRoute,
        urlCityCode,
        handleRouteChange,
        handleSelectMapRoute,
        handleSwitchToMap,
    } = useAppNavigation();

    // Live weekend check for timetable badge
    const [isTodayWeekendOrHoliday, setIsTodayWeekendOrHoliday] = useState<boolean>(() => isWeekend());
    useEffect(() => {
        const timer = setInterval(() => {
            const current = isWeekend();
            setIsTodayWeekendOrHoliday((prev) => (prev !== current ? current : prev));
        }, 60000);
        return () => clearInterval(timer);
    }, []);

    const {currentCity, isCityReady, setCity} = useCityContext();
    const {hasDetailedTimetable, defaultQuickRoutes, defaultRoute} = useCityFeatures();
    const {map} = useAppMapContext();
    const {settings} = useAppSettings();
    const {focusStopSeq} = useMapUIState();
    const {focusStop, requestOpenRoutePicker} = useMapUIActions();

    useGlobalShortcuts({onOpenRoutePicker: requestOpenRoutePicker});

    const isYonseiPage = activeTab === "yonsei";

    const [hasVisitedMap, setHasVisitedMap] = useState<boolean>(() => !isYonseiPage);
    if (!isYonseiPage && !hasVisitedMap) {
        setHasVisitedMap(true);
    }

    // Centered floating RouteScheduleModal state (for cities with detailed timetable)
    const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
    const [scheduleLocation, setScheduleLocation] = useState<"origin" | "dest">("dest");

    // Base-map POI bottom sheet state (auto-closed when a bus stop is focused)
    const [selectedMapPoi, setSelectedMapPoi] = useState<SelectedMapPoi | null>(null);
    const [prevFocusSeq, setPrevFocusSeq] = useState(focusStopSeq);
    if (focusStopSeq !== prevFocusSeq) {
        setPrevFocusSeq(focusStopSeq);
        if (selectedMapPoi !== null) {
            setSelectedMapPoi(null);
        }
    }

    const [pendingMapCenter, setPendingMapCenter] = useState<{ lat: number; lng: number } | null>(null);

    const handleCloseScheduleModal = useCallback(() => setIsScheduleModalOpen(false), []);
    const handleClearSelectedPoi = useCallback(() => setSelectedMapPoi(null), []);

    // Integrated Map-Wiki workspace controller
    const wikiWorkspace = useWikiPinWorkspace({
        currentCityLat: currentCity.lat,
        currentCityLng: currentCity.lng,
        onSwitchToMap: handleSwitchToMap,
        onCloseScheduleModal: handleCloseScheduleModal,
        onClearSelectedPoi: handleClearSelectedPoi,
        onRequestCenterMap: setPendingMapCenter,
    });

    const handleSelectRouteFromWiki = useCallback(
        (routeNo: string, targetCityCode: string) => {
            if (targetCityCode && targetCityCode !== currentCity.code) {
                setCity(targetCityCode, {skipFlyTo: true});
            }
            handleSelectMapRoute(routeNo, targetCityCode || currentCity.code);
        },
        [currentCity.code, setCity, handleSelectMapRoute]
    );

    // Fetch route map for current city once URL/localStorage city has resolved
    const routeMap = useBusRouteMap(isCityReady, currentCity.code);
    const hasRouteMap = Boolean(routeMap && Object.keys(routeMap).length > 0);
    const allRoutes = useMemo(
        () => (routeMap ? Object.keys(routeMap) : defaultQuickRoutes),
        [routeMap, defaultQuickRoutes]
    );
    const activeRoute = useMemo(() => {
        if (!isCityReady) return selectedRoute;
        if (!routeMap || Object.keys(routeMap).length === 0) return selectedRoute;
        if (urlCityCode && urlCityCode !== currentCity.code) {
            return selectedRoute;
        }
        if (routeMap[selectedRoute]) return selectedRoute;

        if (defaultRoute && routeMap[defaultRoute]) {
            return defaultRoute;
        }
        return Object.keys(routeMap)[0] ?? selectedRoute;
    }, [isCityReady, routeMap, selectedRoute, defaultRoute, currentCity.code, urlCityCode]);
    const isRouteDataEnabled = isCityReady && hasRouteMap && Boolean(activeRoute);

    // Handler for opening the centered Route Timetable Modal from Map Pins or Route Header
    const handleOpenSchedule = useCallback(
        (targetRouteOrDoc?: string, location?: "origin" | "dest") => {
            if (!hasDetailedTimetable) return;
            if (targetRouteOrDoc) {
                const cleanRoute = targetRouteOrDoc.replace(/^route:/, "");
                const [targetRoute, routeLoc] = cleanRoute.split(":");
                if (targetRoute && targetRoute !== activeRoute) {
                    handleRouteChange(targetRoute, currentCity.code);
                }
                const parsedLoc = location || (routeLoc === "origin" || routeLoc === "dest" ? routeLoc : undefined);
                if (parsedLoc) {
                    setScheduleLocation(parsedLoc);
                }
            } else if (location) {
                setScheduleLocation(location);
            }
            setIsScheduleModalOpen(true);
        },
        [hasDetailedTimetable, activeRoute, handleRouteChange, currentCity.code]
    );

    const isLivePollingEnabled = isRouteDataEnabled && !isYonseiPage;

    useEffect(() => {
        if (isYonseiPage || !map || !pendingMapCenter) return;
        map.flyTo({
            center: [pendingMapCenter.lng, pendingMapCenter.lat],
            zoom: Math.max(map.getZoom(), 15.5),
            duration: 650,
        });
        const frameId = requestAnimationFrame(() => setPendingMapCenter(null));
        return () => cancelAnimationFrame(frameId);
    }, [isYonseiPage, map, pendingMapCenter]);

    useEffect(() => {
        if (isYonseiPage || !map) return;
        const frameId = requestAnimationFrame(() => {
            try {
                map.resize();
            } catch {
                // Ignore resize errors during unmount
            }
        });
        return () => cancelAnimationFrame(frameId);
    }, [isYonseiPage, map]);

    // Route Variation state scoped per active route (e.g. 30 base route vs via-Sangji)
    const [variantMap, setVariantMap] = useState<Record<string, string | null>>({});
    const selectedVariantId = variantMap[activeRoute] || null;
    const handleSelectVariant = useCallback((variantId: string | null) => {
        setVariantMap((prev) => ({...prev, [activeRoute]: variantId}));
    }, [activeRoute]);

    useEffect(() => {
        if (!isCityReady || !hasRouteMap || isYonseiPage) return;
        if (!activeRoute || activeRoute === selectedRoute) return;
        if (urlCityCode && urlCityCode !== currentCity.code) {
            return;
        }
        const frameId = requestAnimationFrame(() => {
            handleRouteChange(activeRoute, currentCity.code);
        });
        return () => cancelAnimationFrame(frameId);
    }, [isCityReady, hasRouteMap, isYonseiPage, activeRoute, selectedRoute, currentCity.code, urlCityCode, handleRouteChange]);

    // Lock document scroll only when the full-bleed map shell is active (allow normal scrolling on Yonsei page)
    useEffect(() => {
        if (typeof document === "undefined") return;
        const root = document.documentElement;
        if (isYonseiPage) {
            root.classList.remove("wbus-map-lock");
        } else {
            root.classList.add("wbus-map-lock");
        }
        return () => {
            root.classList.remove("wbus-map-lock");
        };
    }, [isYonseiPage]);

    return (
        <div
            className={
                isYonseiPage
                    ? "relative min-h-dvh w-full flex flex-col bg-slate-50 dark:bg-[#090d16]"
                    : "fixed inset-0 w-full h-dvh overflow-hidden bg-slate-50 dark:bg-[#090d16]"
            }
        >
            {/* 1. Real-time Map View Container */}
            <div className={`absolute inset-0 w-full h-full overflow-hidden ${isYonseiPage ? "hidden" : "block"}`}>
                <LiveBusHeaderContainer
                    activeRoute={activeRoute}
                    allRoutes={allRoutes}
                    currentCityCode={currentCity.code}
                    selectedVariantId={selectedVariantId}
                    onSelectRoute={handleSelectMapRoute}
                    onSelectVariant={handleSelectVariant}
                    onOpenScheduleModal={handleOpenSchedule}
                    enabled={isLivePollingEnabled}
                />

                {hasVisitedMap && (
                    <MapErrorBoundary>
                        <MapView
                            isPinPlacementMode={wikiWorkspace.isPinPlacementMode}
                            onPinPlacementClick={(coords) => wikiWorkspace.setPendingPinCoords(coords)}
                            onSelectMapPoi={(poi) => {
                                wikiWorkspace.setPinContextMenu(null);
                                setSelectedMapPoi(poi);
                            }}
                            selectedMapPoi={selectedMapPoi}
                        >
                            <RouteLayer
                                routeName={activeRoute}
                                onRouteChange={handleSelectMapRoute}
                                onOpenScheduleModal={handleOpenSchedule}
                                enabled={isRouteDataEnabled && !isYonseiPage}
                                selectedVariantId={selectedVariantId}
                                cityCode={currentCity.code}
                                dayMode={dayMode}
                                isTodayWeekendOrHoliday={isTodayWeekendOrHoliday}
                                isPinPlacementMode={wikiWorkspace.isPinPlacementMode}
                            />
                            <WikiPinMarker
                                enabled={settings.showWikiPins}
                                selectedSlug={wikiWorkspace.activeWikiModal?.slug ?? null}
                                isPinPlacementMode={wikiWorkspace.isPinPlacementMode}
                                onSelectWikiPin={(slug) => {
                                    setSelectedMapPoi(null);
                                    wikiWorkspace.setPinContextMenu(null);
                                    wikiWorkspace.setActiveWikiModal({slug, mode: "read"});
                                }}
                                onPinContextMenu={(page, position) => {
                                    setSelectedMapPoi(null);
                                    wikiWorkspace.setPinContextMenu({page, position});
                                }}
                            />
                            {wikiWorkspace.pendingPinCoords && (
                                <WikiPinPlacementOverlay
                                    mode={
                                        wikiWorkspace.movingPinTarget || wikiWorkspace.editingPickTarget
                                            ? "move"
                                            : "create"
                                    }
                                    targetTitle={
                                        wikiWorkspace.movingPinTarget?.title ??
                                        (wikiWorkspace.editingPickTarget
                                            ? wikiWorkspace.editingPickTarget.draft.title || wikiWorkspace.editingPickTarget.slug
                                            : undefined)
                                    }
                                    pinColor={
                                        wikiWorkspace.movingPinTarget?.pinColor ??
                                        wikiWorkspace.editingPickTarget?.draft.pinColor
                                    }
                                    isSubmitting={wikiWorkspace.isUpdatingPinMeta}
                                    coords={wikiWorkspace.pendingPinCoords}
                                    onChangeCoords={wikiWorkspace.setPendingPinCoords}
                                    onConfirm={() => void wikiWorkspace.handleConfirmPinLocation()}
                                    onCancel={wikiWorkspace.handleCancelPinPlacement}
                                />
                            )}
                        </MapView>
                    </MapErrorBoundary>
                )}
            </div>

            {/* 1-b. Hidden Yonsei University Mirae Campus Page (`/?page=yonsei_mirae`) */}
            {isYonseiPage && (
                <main
                    className="relative z-10 w-full min-h-dvh px-3 sm:px-6 lg:px-8 py-6 sm:py-10 pb-28 sm:pb-32 flex flex-col items-center">
                    <div className="w-full max-w-6xl flex-1 flex flex-col">
                        <YonseiTimetableWidget
                            onSelectMapRoute={(routeName) => {
                                if (currentCity.code !== "32020") {
                                    setCity("32020", {skipFlyTo: true});
                                }
                                handleSelectMapRoute(routeName, "32020");
                            }}
                            onGoToMap={() => handleSwitchToMap()}
                            dayMode={dayMode}
                        />
                    </div>
                </main>
            )}

            {/* 2. Centered Floating Full Route Timetable Modal (Cities with detailed timetable) */}
            {hasDetailedTimetable && (
                <RouteScheduleModal
                    isOpen={isScheduleModalOpen}
                    routeName={activeRoute}
                    onClose={handleCloseScheduleModal}
                    dayMode={dayMode}
                    isTodayWeekendOrHoliday={isTodayWeekendOrHoliday}
                    initialLocation={scheduleLocation}
                />
            )}

            {/* 2-b. In-Map Wiki Workspace Overlays (Context Menu, Pin List, Reader/Editor, Create) */}
            <WikiWorkspaceOverlay
                workspace={wikiWorkspace}
                onSelectRouteFromWiki={handleSelectRouteFromWiki}
            />

            {/* 2-c. In-Map Base POI Detail & Nearby Bus Stops Sheet */}
            <MapPoiBottomSheet
                poi={selectedMapPoi}
                onClose={handleClearSelectedPoi}
                onSelectNearbyStop={(stop) => {
                    markModalReplacing("poi-detail");
                    setSelectedMapPoi(null);
                    focusStop(stop, {openBusList: isDesktopViewport()});
                    if (map && stop.gpslong && stop.gpslati) {
                        map.flyTo({
                            center: [stop.gpslong, stop.gpslati],
                            zoom: Math.max(map.getZoom(), 15.5),
                            offset: [0, -110],
                            duration: 450,
                        });
                    }
                }}
                onCreateWikiPinAtPoi={(poi) => {
                    markModalReplacing("poi-detail");
                    setSelectedMapPoi(null);
                    wikiWorkspace.setCreateWikiDraft({
                        lat: poi.lat,
                        lng: poi.lng,
                        draft: {
                            title: poi.name,
                            subtitle: poi.categoryLabel,
                            tagsText: poi.categoryTag,
                        },
                    });
                }}
            />

            {/* 3. Unified Bottom Floating Pill Navigation Bar */}
            <LiveBusBottomNavContainer
                allRoutes={allRoutes}
                activeRoute={activeRoute}
                currentCityCode={currentCity.code}
                onSelectRoute={(route) => handleSelectMapRoute(route, currentCity.code)}
                selectedVariantId={selectedVariantId}
                onSelectVariant={handleSelectVariant}
                onOpenWikiPinList={wikiWorkspace.handleOpenWikiPinList}
                onCancelAddWikiPin={wikiWorkspace.handleCancelPinPlacement}
                isPinPlacementMode={wikiWorkspace.isPinPlacementMode}
                isYonseiPage={isYonseiPage}
                onSwitchToMap={() => handleSwitchToMap()}
                enabled={isLivePollingEnabled}
            />

            {/* 4. First-Visit Onboarding Modal */}
            <OnboardingModal/>
        </div>
    );
}

export function AppShell() {
    return (
        <MapUIProvider>
            <AppShellContent/>
        </MapUIProvider>
    );
}

export default AppShell;
