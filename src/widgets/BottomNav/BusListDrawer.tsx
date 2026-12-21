"use client";

import React, {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {PanelLeftOpen} from "lucide-react";
import {useSWRConfig} from "swr";
import {useAppMapContext} from "@shared/context/AppMapContext";
import {useMapUIActions, useMapUIState} from "@shared/context/MapUIContext";
import {UI_TEXT} from "@shared/config/locale";
import {useIsDesktop} from "@shared/ui/useIsDesktop";
import {BottomSheet, markModalReplacing} from "@shared/ui";
import {triggerHaptic} from "@shared/utils/haptics";
import {type RouteVariationStop, useRouteVariations} from "@entities/route";
import type {DirectionCode, RouteVariation} from "@entities/route/types";
import {getRouteMeta} from "@entities/route/routeMetadata";
import {useSchedule} from "@entities/schedule/hooks";
import {useCityContext, useCityFeatures} from "@entities/city";
import {findPairedOppositeStop, useBusStop, useFavoriteStops} from "@entities/station";
import type {BusItem} from "@entities/bus/types";
import type {BusStop} from "@entities/station/types";

import {findNearestBusEntity, type MatchedBusStopEntry, useBusStopMatcher} from "./hooks/useBusStopMatcher";
import {useStopSearchFilter} from "./hooks/useStopSearchFilter";
import {useElapsedTimeAgo} from "./hooks/useElapsedTimeAgo";
import {BusDrawerHeader} from "./ui/BusDrawerHeader";
import {BusDrawerFilterBar} from "./ui/BusDrawerFilterBar";
import {BusDrawerTimelineList} from "./ui/BusDrawerTimelineList";
import {DesktopSplitStopView} from "./ui/DesktopSplitStopView";
import {RunningBusesJumpStrip} from "./ui/RunningBusesJumpStrip";

interface BusListDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    selectedRoute: string;
    runningBuses: BusItem[];
    isConnecting: boolean;
    getDirection?: (nodeId: string | null | undefined, nodeOrd: number, routeId?: string | null) => DirectionCode;
    onBusClick: (lat: number, lng: number) => void;
    lastUpdated?: number | null;
    onReconnect?: () => void;
    onRouteChange?: (routeName: string) => void;
    selectedVariantId?: string | null;
    onSelectVariant?: (variantId: string | null) => void;
}

export const BusListDrawer: React.FC<BusListDrawerProps> = ({
                                                                isOpen,
                                                                onClose,
                                                                selectedRoute,
                                                                runningBuses,
                                                                isConnecting,
                                                                getDirection,
                                                                onBusClick,
                                                                lastUpdated,
                                                                onReconnect,
                                                                onRouteChange,
                                                                selectedVariantId: controlledVariantId,
                                                                onSelectVariant,
                                                            }) => {
    const {map} = useAppMapContext();
    const {currentCity} = useCityContext();
    const {hasDetailedTimetable, hasRouteVariations} = useCityFeatures();

    const {mutate} = useSWRConfig();
    const {
        variations,
        isLoading: isVariationsLoading,
        error: variationsError,
    } = useRouteVariations(selectedRoute, isOpen, currentCity.code);
    const nationwideStops = useBusStop(isOpen && !hasRouteVariations ? selectedRoute : "", currentCity.code);
    const {routes: scheduleRoutes} = useSchedule(isOpen && hasDetailedTimetable);
    const {isFavoriteStop, toggleFavoriteStop} = useFavoriteStops(currentCity.code);

    const isDesktop = useIsDesktop();
    const {focusedStop, focusStopSeq, deselectStopSeq, isDesktopSidebarCollapsed} = useMapUIState();
    const {focusStop, selectBusMarker, toggleDesktopSidebar} = useMapUIActions();

    const [internalVariantId, setInternalVariantId] = useState<string | null>(null);
    const selectedVariantId = controlledVariantId !== undefined ? controlledVariantId : internalVariantId;
    const setSelectedVariantId = onSelectVariant ?? setInternalVariantId;
    const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
    const [selectedStop, setSelectedStop] = useState<BusStop | null>(null);
    const [nearestBusVehicleNo, setNearestBusVehicleNo] = useState<string | null>(null);
    const [isSplitCollapsed, setIsSplitCollapsed] = useState(false);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [stopsTimedOutKey, setStopsTimedOutKey] = useState<string | null>(null);
    const [retryNonce, setRetryNonce] = useState(0);
    const listRef = useRef<HTMLDivElement>(null);
    const jumpStripRef = useRef<HTMLDivElement>(null);
    const hasAutoScrolledRef = useRef<string | null>(null);
    const suppressNextMapSyncRef = useRef(false);

    // Sync external focus stop requests (from map marker click, search, or favorite pill)
    const [prevFocusSeq, setPrevFocusSeq] = useState(focusStopSeq);
    if (focusStopSeq !== prevFocusSeq) {
        setPrevFocusSeq(focusStopSeq);
        if (focusedStop && focusedStop.nodeid) {
            setSelectedStop(focusedStop);
            setSelectedStopId(focusedStop.nodeid);
        }
    }
    useEffect(() => {
        if (focusStopSeq > 0 && focusedStop?.nodeid) {
            suppressNextMapSyncRef.current = true;
        }
    }, [focusStopSeq, focusedStop]);

    // Deselect stop or close split on desktop when empty map area is clicked
    const [prevDeselectSeq, setPrevDeselectSeq] = useState(deselectStopSeq);
    if (deselectStopSeq !== prevDeselectSeq) {
        setPrevDeselectSeq(deselectStopSeq);
        if (isDesktop) {
            setSelectedStop(null);
            setSelectedStopId(null);
        }
    }

    // Reset stop selection on route change
    const [prevRoute, setPrevRoute] = useState(selectedRoute);
    if (selectedRoute !== prevRoute) {
        setPrevRoute(selectedRoute);
        setSelectedStop(null);
        setSelectedStopId(null);
        setNearestBusVehicleNo(null);
        setIsSplitCollapsed(false);
    }

    // Route Metadata
    const meta = useMemo(() => getRouteMeta(selectedRoute, currentCity.code), [selectedRoute, currentCity.code]);

    // Construct synthetic single variation for nationwide cities when variations are not yet resolved
    const nationwideVariations = useMemo<RouteVariation[]>(() => {
        if (hasRouteVariations || !nationwideStops || nationwideStops.length === 0) return [];
        return [
            {
                routeId: selectedRoute,
                label: `${selectedRoute}`,
                stops: nationwideStops as RouteVariationStop[],
                stopCount: nationwideStops.length,
                turningStop: null,
            },
        ];
    }, [hasRouteVariations, nationwideStops, selectedRoute]);

    const effectiveVariations = variations.length > 0 ? variations : nationwideVariations;

    // Active variant object
    const currentVariant = useMemo(() => {
        if (!effectiveVariations || effectiveVariations.length === 0) return null;
        if (selectedVariantId) {
            const matched = effectiveVariations.find((v) => v.routeId === selectedVariantId);
            if (matched) return matched;
        }
        const variantWithBuses = runningBuses.find(
            (b) => b.routeid && effectiveVariations.some((v) => v.routeId === b.routeid)
        )?.routeid;
        if (variantWithBuses) {
            const matched = effectiveVariations.find((v) => v.routeId === variantWithBuses);
            if (matched) return matched;
        }
        return effectiveVariations[0];
    }, [effectiveVariations, selectedVariantId, runningBuses]);

    const currentStops = useMemo(() => currentVariant?.stops ?? [], [currentVariant]);
    const turningStop = useMemo(() => currentVariant?.turningStop ?? null, [currentVariant]);

    // Count running buses per variation
    const busesPerVariation = useMemo(() => {
        const mapCounts = new Map<string, number>();
        for (const bus of runningBuses) {
            if (bus.routeid) {
                mapCounts.set(bus.routeid, (mapCounts.get(bus.routeid) ?? 0) + 1);
            }
        }
        return mapCounts;
    }, [runningBuses]);

    // ESC key close listener
    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                if (isDesktop) {
                    setSelectedStop(null);
                    setSelectedStopId(null);
                    return;
                }
                onClose();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isOpen, onClose, isDesktop]);

    // Stop loading timeout fallback (~8s) so empty/failed states never spin indefinitely
    const stopsKey = `${currentCity.code}:${selectedRoute}:${retryNonce}`;
    const stopsTimedOut = stopsTimedOutKey === stopsKey;
    useEffect(() => {
        if (!isOpen || currentStops.length > 0 || stopsTimedOut || Boolean(variationsError)) return;
        const timer = setTimeout(() => {
            setStopsTimedOutKey(stopsKey);
        }, 8000);
        return () => clearTimeout(timer);
    }, [isOpen, currentStops.length, stopsTimedOut, variationsError, stopsKey]);

    const isLoadingStops =
        currentStops.length === 0 &&
        !stopsTimedOut &&
        !variationsError &&
        (isVariationsLoading || !hasRouteVariations || variations.length === 0);

    // Live elapsed time hook
    const rawTimeAgo = useElapsedTimeAgo(lastUpdated, isOpen);
    const timeAgo = lastUpdated ? rawTimeAgo : "대기 중";

    // Route Sub info
    const matchedSchedule = useMemo(() => {
        return scheduleRoutes.find((r) => r.routeNo === selectedRoute);
    }, [scheduleRoutes, selectedRoute]);

    const routeInterval = matchedSchedule?.interval;
    const routeSubInfo = useMemo(() => {
        const routePath = `${meta.origin} → ${meta.destination}`;
        return routeInterval ? `${routePath} · ${routeInterval}` : routePath;
    }, [meta.origin, meta.destination, routeInterval]);

    // Stop Search & Filter Hook
    const {
        directionFilter,
        setDirectionFilter,
        stopSearchQuery,
        setStopSearchQuery,
        hasDirections,
        favoriteStopsCountInRoute,
        filteredStops,
    } = useStopSearchFilter({currentStops, isFavoriteStop});

    // Bus Stop Matcher Hook
    const {busesByStopKey} = useBusStopMatcher({
        runningBuses,
        currentStops,
        effectiveVariations,
        currentVariant,
        getDirection,
    });

    // Running buses quick-jump list derived from currently visible stops
    const matchedBusesForJump = useMemo<MatchedBusStopEntry[]>(() => {
        const items: MatchedBusStopEntry[] = [];
        for (const stop of filteredStops) {
            const stopKey = `${stop.nodeid}-${stop.nodeord ?? ""}`;
            const busesHere = busesByStopKey.get(stopKey);
            if (!busesHere || busesHere.length === 0) continue;
            for (const bus of busesHere) {
                const plateDigits =
                    bus.vehicleno.replace(/[^0-9]/g, "").slice(-4) || bus.vehicleno.slice(-4);
                items.push({stopKey, stop, plateDigits, bus});
            }
        }
        return items;
    }, [filteredStops, busesByStopKey]);

    const scrollStopKeyIntoView = useCallback((stopKey: string, initialSnap: boolean = false) => {
        const alignToCenter = (behavior: ScrollBehavior, onlyIfOffCenter: boolean) => {
            const container = listRef.current;
            if (!container) return;
            const targetEl = container.querySelector(
                `[data-stop-key="${CSS.escape(stopKey)}"]`
            ) as HTMLElement | null;
            if (!targetEl) return;
            if (onlyIfOffCenter) {
                const containerRect = container.getBoundingClientRect();
                const targetRect = targetEl.getBoundingClientRect();
                const containerCenter = containerRect.top + containerRect.height / 2;
                const targetCenter = targetRect.top + targetRect.height / 2;
                if (Math.abs(targetCenter - containerCenter) <= 24) return;
            }
            targetEl.scrollIntoView({behavior, block: "center"});
        };

        requestAnimationFrame(() => {
            alignToCenter(initialSnap ? "auto" : "smooth", false);
            // Re-check once after content-visibility layout settles to prevent overshoot
            setTimeout(() => {
                requestAnimationFrame(() => {
                    alignToCenter("auto", true);
                });
            }, initialSnap ? 80 : 320);
        });
    }, []);

    const scrollTimelineToBusEntry = useCallback(
        (entry: MatchedBusStopEntry, initialSnap: boolean = false) => {
            scrollStopKeyIntoView(entry.stopKey, initialSnap);
            requestAnimationFrame(() => {
                if (jumpStripRef.current) {
                    const jumpChip = jumpStripRef.current.querySelector(
                        `[data-bus-jump="${CSS.escape(entry.bus.vehicleno)}"]`
                    );
                    if (jumpChip) {
                        jumpChip.scrollIntoView({
                            behavior: initialSnap ? "auto" : "smooth",
                            block: "nearest",
                            inline: "nearest",
                        });
                    }
                }
            });
        },
        [scrollStopKeyIntoView]
    );

    // Keep the route timeline aligned & scrolled to the running bus entity nearest to the current map center
    const syncNearestBusToMapCenter = useCallback(() => {
        if (!map || !isOpen || stopSearchQuery.trim().length > 0 || selectedStop) return;
        if (suppressNextMapSyncRef.current) {
            suppressNextMapSyncRef.current = false;
            return;
        }

        if (matchedBusesForJump.length === 0) {
            setNearestBusVehicleNo(null);
            return;
        }

        const center = map.getCenter();
        const nearestBus = findNearestBusEntity(center, matchedBusesForJump);
        if (!nearestBus) return;

        setNearestBusVehicleNo(nearestBus.bus.vehicleno);
        scrollTimelineToBusEntry(nearestBus);
    }, [map, isOpen, stopSearchQuery, selectedStop, matchedBusesForJump, scrollTimelineToBusEntry]);

    useEffect(() => {
        if (!isOpen || !map) return;

        map.on("moveend", syncNearestBusToMapCenter);
        return () => {
            map.off("moveend", syncNearestBusToMapCenter);
        };
    }, [isOpen, map, syncNearestBusToMapCenter]);

    // Auto-scroll on initial load to the running bus nearest to the map center (or first running bus)
    useEffect(() => {
        if (!isOpen) {
            hasAutoScrolledRef.current = null;
            return;
        }

        if (hasAutoScrolledRef.current === selectedRoute) return;
        if (!listRef.current || currentStops.length === 0) return;

        const timer = setTimeout(() => {
            if (!listRef.current) return;

            if (map && matchedBusesForJump.length > 0) {
                const nearestBus = findNearestBusEntity(map.getCenter(), matchedBusesForJump);
                if (nearestBus) {
                    setNearestBusVehicleNo(nearestBus.bus.vehicleno);
                    scrollTimelineToBusEntry(nearestBus, true);
                    hasAutoScrolledRef.current = selectedRoute;
                    return;
                }
            }

            const targetEl =
                listRef.current.querySelector('[data-has-bus="true"]') ||
                listRef.current.querySelector('[data-selected-stop="true"]');

            if (targetEl) {
                const targetStopKey = targetEl.getAttribute("data-stop-key");
                if (targetStopKey) {
                    scrollStopKeyIntoView(targetStopKey, true);
                } else {
                    targetEl.scrollIntoView({behavior: "auto", block: "center"});
                }
                hasAutoScrolledRef.current = selectedRoute;
            }
        }, 150);

        return () => clearTimeout(timer);
    }, [
        isOpen,
        selectedRoute,
        currentStops.length,
        busesByStopKey.size,
        map,
        matchedBusesForJump,
        scrollTimelineToBusEntry,
        scrollStopKeyIntoView,
    ]);

    // Interaction handlers
    const handleStopClick = useCallback(
        (stop: RouteVariationStop) => {
            setSelectedStopId(stop.nodeid);
            setSelectedStop(stop);

            if (map && stop.gpslong && stop.gpslati) {
                suppressNextMapSyncRef.current = true;
                map.flyTo({
                    center: [stop.gpslong, stop.gpslati],
                    zoom: Math.max(map.getZoom(), 16),
                    duration: 500,
                });
            }

            if (!isDesktop) {
                markModalReplacing("bus-list");
                onClose();
            }
            focusStop(stop);
        },
        [isDesktop, map, onClose, focusStop]
    );

    const handleBusBadgeClick = useCallback(
        (e: React.MouseEvent, lat: number, lng: number) => {
            e.stopPropagation();
            suppressNextMapSyncRef.current = true;
            const matchedBus = runningBuses.find(
                (b) => Math.abs(b.gpslati - lat) < 0.0001 && Math.abs(b.gpslong - lng) < 0.0001
            );
            if (matchedBus) {
                setNearestBusVehicleNo(matchedBus.vehicleno);
                selectBusMarker(`${selectedRoute}-${matchedBus.vehicleno}`);
            }
            if (map && lat && lng) {
                map.flyTo({
                    center: [lng, lat],
                    zoom: Math.max(map.getZoom(), 15),
                    duration: 550,
                });
            } else {
                onBusClick(lat, lng);
            }
            if (!isDesktop) {
                onClose();
            }
        },
        [isDesktop, map, onBusClick, onClose, runningBuses, selectBusMarker, selectedRoute]
    );

    const handleRefresh = useCallback(() => {
        setIsRefreshing(true);
        if (onReconnect) onReconnect();
        setTimeout(() => setIsRefreshing(false), 800);
    }, [onReconnect]);

    const handleRetryStops = useCallback(() => {
        setRetryNonce((prev) => prev + 1);
        void mutate(["routeVariations", currentCity.code, selectedRoute]);
        if (!hasRouteVariations && selectedRoute) {
            void mutate(`route-stops:${currentCity.code}:${selectedRoute}`);
        }
        if (onReconnect) onReconnect();
    }, [mutate, currentCity.code, selectedRoute, hasRouteVariations, onReconnect]);

    const handleJumpToBusStop = useCallback(
        (stopKey: string, stop: RouteVariationStop, vehicleno?: string) => {
            triggerHaptic("selection");
            suppressNextMapSyncRef.current = true;
            setSelectedStopId(stop.nodeid);
            if (vehicleno) {
                setNearestBusVehicleNo(vehicleno);
                selectBusMarker(`${selectedRoute}-${vehicleno}`);
            }
            const matchedBus = vehicleno ? runningBuses.find((b) => b.vehicleno === vehicleno) : undefined;
            const targetLat = matchedBus?.gpslati || stop.gpslati;
            const targetLng = matchedBus?.gpslong || stop.gpslong;
            if (map && targetLat && targetLng) {
                map.flyTo({
                    center: [targetLng, targetLat],
                    zoom: Math.max(map.getZoom(), 15),
                    duration: 550,
                });
            }
            scrollStopKeyIntoView(stopKey, true);
        },
        [map, runningBuses, scrollStopKeyIntoView, selectBusMarker, selectedRoute]
    );

    // Paired opposite stop derivation
    const pairedOppositeStop = useMemo(() => {
        if (!selectedStop || currentStops.length === 0) return null;
        return findPairedOppositeStop(selectedStop, currentStops);
    }, [selectedStop, currentStops]);

    const isSelectedStopRouteStop = useMemo(() => {
        if (!selectedStop || currentStops.length === 0) return false;
        return currentStops.some((s) => s.nodeid === selectedStop.nodeid);
    }, [selectedStop, currentStops]);

    if (!isOpen && !isDesktop) return null;

    const hasBottomSplit = isDesktop && Boolean(selectedStop);

    const drawerHeader = (
        <BusDrawerHeader
            selectedRoute={selectedRoute}
            routeSubInfo={routeSubInfo}
            runningBusCount={runningBuses.length}
            isConnecting={isConnecting}
            timeAgo={timeAgo}
            isRefreshing={isRefreshing}
            hasBottomSplit={hasBottomSplit}
            colorTheme={meta?.colorTheme}
            onRefresh={handleRefresh}
            onClose={onClose}
            onCollapseDesktopSidebar={toggleDesktopSidebar}
        />
    );

    const timelineSection = (
        <div
            className={`w-full flex flex-col overflow-hidden transition-all duration-300 ${
                hasBottomSplit
                    ? isSplitCollapsed
                        ? "flex-1 h-[calc(100%-56px)]"
                        : "flex-[40] h-[40%] min-h-[160px]"
                    : "flex-1 min-h-0"
            }`}
        >
            {/* 1.5 Variation Tabs & 2. Direction Filter / Search */}
            <BusDrawerFilterBar
                effectiveVariations={effectiveVariations}
                currentVariant={currentVariant}
                busesPerVariation={busesPerVariation}
                onSelectVariant={setSelectedVariantId}
                hasDirections={hasDirections}
                directionFilter={directionFilter}
                onDirectionFilterChange={setDirectionFilter}
                favoriteStopsCountInRoute={favoriteStopsCountInRoute}
                stopCount={currentStops.length}
                stopSearchQuery={stopSearchQuery}
                onSearchQueryChange={setStopSearchQuery}
                turningStop={turningStop}
                colorTheme={meta?.colorTheme}
            />

            {/* 2.5 Live Running Buses Quick-Jump Strip */}
            <RunningBusesJumpStrip
                jumpStripRef={jumpStripRef}
                matchedBusesForJump={matchedBusesForJump}
                nearestBusVehicleNo={nearestBusVehicleNo}
                colorTheme={meta?.colorTheme}
                onJumpToBusStop={handleJumpToBusStop}
            />

            {/* 3. Bus Stop Timeline List Body */}
            <BusDrawerTimelineList
                listRef={listRef}
                currentStopsCount={currentStops.length}
                filteredStops={filteredStops}
                stopSearchQuery={stopSearchQuery}
                busesByStopKey={busesByStopKey}
                selectedStopId={selectedStopId}
                turningStop={turningStop}
                nearestBusVehicleNo={nearestBusVehicleNo}
                isFavoriteStop={isFavoriteStop}
                toggleFavoriteStop={toggleFavoriteStop}
                onStopClick={handleStopClick}
                onBusBadgeClick={handleBusBadgeClick}
                colorTheme={meta?.colorTheme}
                isLoadingStops={isLoadingStops}
                stopsError={variationsError}
                onRetry={handleRetryStops}
            />
        </div>
    );

    if (!isDesktop) {
        return (
            <BottomSheet
                isOpen={isOpen}
                onClose={onClose}
                ariaLabel={UI_TEXT.MAP_VIEW.BUS_DRAWER.DRAWER_ARIA}
                modalId="bus-list"
                role="complementary"
                heightClassName="h-[82dvh] max-h-[82dvh]"
                handleContent={drawerHeader}
            >
                {timelineSection}
            </BottomSheet>
        );
    }

    if (isDesktopSidebarCollapsed) {
        const metaThemeBg = meta?.colorTheme?.bg ?? "bg-blue-600";
        const metaThemeText = meta?.colorTheme?.text ?? "text-blue-700 dark:text-blue-300";
        return (
            <button
                type="button"
                onClick={toggleDesktopSidebar}
                aria-label="버스 목록 사이드바 펼치기"
                title="버스 목록 사이드바 펼치기"
                className="hidden lg:flex z-40 fixed top-4 left-4 items-center gap-2 pl-2.5 pr-3.5 py-2 min-h-[44px] rounded-full bg-white/95 dark:bg-[#11131a]/95 backdrop-blur-xl border border-slate-200/80 dark:border-white/10 shadow-xl hover:shadow-2xl transition-all duration-200 cursor-pointer active:scale-95"
            >
                <span
                    className={`inline-flex items-center justify-center px-2 py-0.5 rounded-full text-xs font-black text-white shadow-xs ${metaThemeBg}`}
                >
                    {UI_TEXT.COMMON.ROUTE_NUMBER(selectedRoute)}
                </span>
                <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${metaThemeText}`}>
                    {!isConnecting && runningBuses.length > 0 && (
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0"/>
                    )}
                    <span className="whitespace-nowrap">
                        {isConnecting
                            ? UI_TEXT.CONNECTION.CONNECTING
                            : UI_TEXT.MAP_VIEW.BUS_DRAWER.LIVE_BUS_COUNT(runningBuses.length)}
                    </span>
                </span>
                <PanelLeftOpen className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 ml-0.5"/>
            </button>
        );
    }

    return (
        <aside
            aria-label={UI_TEXT.MAP_VIEW.BUS_DRAWER.DRAWER_ARIA}
            className="hidden lg:flex z-40 fixed top-4 bottom-4 left-4 w-[380px] xl:w-[420px] max-h-[calc(100dvh-32px)] bg-white/95 dark:bg-[#11131a]/95 backdrop-blur-xl border border-slate-200/80 dark:border-white/10 rounded-3xl shadow-2xl overflow-hidden flex-col transition-all duration-300 ease-out"
        >
            <div className="shrink-0">{drawerHeader}</div>

            {/* Upper Section: Route Overview & Stops Timeline */}
            {timelineSection}

            {/* Lower Section: Context-Aware Split View (Selected Stop Details on Desktop) */}
            {hasBottomSplit && selectedStop && (
                <DesktopSplitStopView
                    selectedStop={selectedStop}
                    isSelectedStopRouteStop={isSelectedStopRouteStop}
                    pairedOppositeStop={pairedOppositeStop}
                    isFavoriteStop={isFavoriteStop}
                    toggleFavoriteStop={toggleFavoriteStop}
                    isCollapsed={isSplitCollapsed}
                    onToggleCollapse={() => setIsSplitCollapsed((prev) => !prev)}
                    onClose={() => {
                        setSelectedStop(null);
                        setSelectedStopId(null);
                    }}
                    onSelectStop={(oppStop) => {
                        setSelectedStop(oppStop);
                        setSelectedStopId(oppStop.nodeid);
                        focusStop(oppStop);
                    }}
                    colorTheme={meta?.colorTheme}
                    cityName={currentCity.name.split("/")[0]}
                    selectedRoute={selectedRoute}
                    currentCityCode={currentCity.code}
                    onRouteChange={onRouteChange}
                />
            )}
        </aside>
    );
};
