"use client";

import React, {memo, useCallback, useEffect, useMemo, useState} from "react";
import {BookOpen, Bus, ChevronDown, Compass, MapIcon, MapPin, MapPinPlus, Settings, Sparkles, X,} from "lucide-react";

import {APP_CONFIG, MAP_SETTINGS} from "@shared/config/env";
import {UI_TEXT} from "@shared/config/locale";
import {useAppMapContext} from "@shared/context/AppMapContext";
import {useIsDesktop} from "@shared/ui/useIsDesktop";
import {useCityContext} from "@entities/city";
import {getRouteMeta} from "@entities/route";
import {CitySelectModal} from "@features/city-select";
import {RouteSelectModal} from "@features/map-view/RouteSelectModal";
import {SettingsModal} from "@features/settings";
import {triggerHaptic} from "@shared/utils/haptics";

import {BusListDrawer} from "./BusListDrawer";

import type {BusItem, LiveConnectionStatus} from "@entities/bus/types";
import type {DirectionCode} from "@entities/route/types";
import type {DayMode} from "@shared/types/navigation";

export type {DayMode};

export interface BottomNavProps {
    // Timetable day mode options (Wonju only)
    dayMode?: DayMode;
    onDayModeChange?: (mode: DayMode) => void;
    isTodayWeekendOrHoliday?: boolean;

    // Real-time Map & Route options
    allRoutes?: string[];
    selectedRoute?: string;
    onSelectRoute?: (route: string) => void;
    selectedVariantId?: string | null;
    onSelectVariant?: (variantId: string | null) => void;
    runningBuses?: BusItem[];
    getDirection?: (nodeId: string | null | undefined, nodeOrd: number, routeId?: string | null) => DirectionCode;
    onBusClick?: (lat: number, lng: number) => void;
    connectionStatus?: LiveConnectionStatus;
    hasFetched?: boolean;
    lastUpdated?: number | null;
    onReconnect?: () => void;
    onOpenWikiPinList?: () => void;
    onCancelAddWikiPin?: () => void;
    isPinPlacementMode?: boolean;
    isYonseiPage?: boolean;
    onSwitchToMap?: () => void;
    className?: string;
}

/**
 * Unified Floating Pill Navigation Bar (Map-Centric Architecture):
 * - Brand Identity (Click to recenter current city)
 * - Region Selector Button (140-city modal + detected city indicator)
 * - Route Selector & Running Bus List Drawer Toggle
 * - Settings Modal Trigger (Yonsei options, Theme, DayMode, Device Preferences)
 */
function BottomNavComponent({
                                dayMode: _dayMode = "AUTO",
                                onDayModeChange: _onDayModeChange,
                                isTodayWeekendOrHoliday: _isTodayWeekendOrHoliday = false,
                                allRoutes = [],
                                selectedRoute = "",
                                onSelectRoute,
                                selectedVariantId = null,
                                onSelectVariant,
                                runningBuses = [],
                                getDirection,
                                onBusClick,
                                connectionStatus = "connected",
                                hasFetched = true,
                                lastUpdated,
                                onReconnect,
                                onOpenWikiPinList,
                                onCancelAddWikiPin,
                                isPinPlacementMode = false,
                                isYonseiPage = false,
                                onSwitchToMap,
                                className = "",
                            }: BottomNavProps) {
    const {map} = useAppMapContext();
    const {
        currentCity,
        detectedCity,
        confirmDetectedCity,
        dismissDetectedCity,
    } = useCityContext();

    // SSR-safe desktop breakpoint subscription and modal/drawer states
    const isDesktop = useIsDesktop();
    const [isMobileBusListOpen, setIsMobileBusListOpen] = useState(false);
    const isBusListOpen = !isYonseiPage && (isDesktop || isMobileBusListOpen);
    const [isCityModalOpen, setIsCityModalOpen] = useState(false);
    const [isRoutePickerOpen, setIsRoutePickerOpen] = useState(false);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);

    const handleToggleBusList = useCallback(() => {
        if (isYonseiPage) {
            triggerHaptic("selection");
            onSwitchToMap?.();
            if (!isDesktop) {
                setIsMobileBusListOpen(true);
            }
            return;
        }
        if (isDesktop) {
            return;
        }
        triggerHaptic("selection");
        const next = !isMobileBusListOpen;
        setIsMobileBusListOpen(next);
        if (next && typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("wbus:close-stop-popup"));
            window.dispatchEvent(new CustomEvent("wbus:close-timetable"));
        }
    }, [isYonseiPage, onSwitchToMap, isDesktop, isMobileBusListOpen]);

    // Listen to close/open bus list custom events
    useEffect(() => {
        if (typeof window === "undefined") return;
        const handleCloseBusList = () => setIsMobileBusListOpen(false);
        const handleOpenBusList = () => setIsMobileBusListOpen(true);
        window.addEventListener("wbus:close-bus-list", handleCloseBusList);
        window.addEventListener("wbus:open-bus-list", handleOpenBusList);
        return () => {
            window.removeEventListener("wbus:close-bus-list", handleCloseBusList);
            window.removeEventListener("wbus:open-bus-list", handleOpenBusList);
        };
    }, []);

    const handleDefaultBusClick = useCallback(
        (lat: number, lng: number) => {
            if (onBusClick) {
                onBusClick(lat, lng);
            } else if (map) {
                map.flyTo({
                    center: [lng, lat],
                    zoom: map.getZoom(),
                    duration: MAP_SETTINGS.ANIMATION.FLY_TO_MS,
                });
            }
        },
        [onBusClick, map]
    );

    const handleRecenterCity = useCallback(() => {
        triggerHaptic("light");
        if (isYonseiPage) {
            onSwitchToMap?.();
        }
        if (!map) return;
        map.flyTo({
            center: [currentCity.lng, currentCity.lat],
            zoom: currentCity.zoom,
            duration: 900,
        });
    }, [isYonseiPage, onSwitchToMap, map, currentCity]);

    const isConnecting = !hasFetched || connectionStatus === "connecting";
    const shortCityName = currentCity.name.split("/")[0];
    const hasPendingRegion = Boolean(detectedCity && detectedCity.code !== currentCity.code);
    const routeMeta = useMemo(() => getRouteMeta(selectedRoute, currentCity.code), [selectedRoute, currentCity.code]);

    return (
        <>
            {/* 1. Region Selection Modal (140 Nationwide Cities) */}
            <CitySelectModal
                isOpen={isCityModalOpen}
                onClose={() => setIsCityModalOpen(false)}
            />

            {/* 2. Route Selection Modal (Search, Categories, Grid) */}
            <RouteSelectModal
                isOpen={isRoutePickerOpen}
                onClose={() => setIsRoutePickerOpen(false)}
                allRoutes={allRoutes}
                selectedRoute={selectedRoute}
                onSelectRoute={(route) => {
                    onSelectRoute?.(route);
                    setIsRoutePickerOpen(false);
                }}
            />

            {/* 2-b. Cookie-backed Settings Modal */}
            <SettingsModal
                isOpen={isSettingsOpen}
                onClose={() => setIsSettingsOpen(false)}
            />

            {/* 3. Expandable Floating Running Bus List (Desktop Sidebar / Mobile BottomSheet) */}
            {isBusListOpen && (
                <BusListDrawer
                    isOpen={isBusListOpen}
                    onClose={() => {
                        if (!isDesktop) setIsMobileBusListOpen(false);
                    }}
                    selectedRoute={selectedRoute}
                    runningBuses={runningBuses}
                    isConnecting={isConnecting}
                    getDirection={getDirection}
                    onBusClick={handleDefaultBusClick}
                    lastUpdated={lastUpdated}
                    onReconnect={onReconnect}
                    onRouteChange={onSelectRoute}
                    selectedVariantId={selectedVariantId}
                    onSelectVariant={onSelectVariant}
                />
            )}

            <div
                className={`fixed bottom-[calc(env(safe-area-inset-bottom,0px)+1.125rem)] left-1/2 ${
                    isYonseiPage
                        ? "max-w-[calc(100vw-1rem)]"
                        : "lg:left-[calc(50%+198px)] xl:left-[calc(50%+218px)] max-w-[calc(100vw-1rem)] lg:max-w-[calc(100vw-428px)] xl:max-w-[calc(100vw-468px)]"
                } -translate-x-1/2 z-50 pointer-events-auto flex flex-col items-center gap-2.5 sm:w-auto ${className}`}
            >
                {/* Floating Region Switch Prompt Pill */}
                {!isYonseiPage && hasPendingRegion && detectedCity && !isBusListOpen && (
                    <div
                        className="flex items-center gap-2 max-w-full pl-3 pr-2 py-1.5 bg-white/92 dark:bg-[#11131a]/92 backdrop-blur-2xl text-slate-900 dark:text-white rounded-full shadow-[0_10px_30px_rgba(0,0,0,0.16)] dark:shadow-[0_10px_30px_rgba(0,0,0,0.6)] border border-black/10 dark:border-white/15 animate-fadeIn select-none"
                        role="status"
                        aria-live="polite"
                    >
                        <Compass
                            className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 animate-spin shrink-0"
                            style={{animationDuration: "6s"}}
                        />
                        <span
                            className="text-xs font-extrabold tracking-tight flex items-center gap-1 min-w-0 whitespace-nowrap">
                            <span className="shrink-0">{UI_TEXT.MAP_VIEW.BOTTOM_NAV.MAP_POSITION_LABEL}</span>
                            <strong
                                className="text-blue-600 dark:text-blue-400 font-black truncate max-w-[110px] sm:max-w-[180px]">
                                {detectedCity.name}
                            </strong>
                        </span>
                        <button
                            type="button"
                            onClick={confirmDetectedCity}
                            className="px-2.5 py-1 rounded-full bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-black transition-all cursor-pointer active:scale-95 whitespace-nowrap shadow-xs shrink-0"
                        >
                            {UI_TEXT.MAP_VIEW.BOTTOM_NAV.VIEW_REGION_ROUTES}
                        </button>
                        <button
                            type="button"
                            onClick={dismissDetectedCity}
                            className="p-1 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors cursor-pointer shrink-0"
                            aria-label={UI_TEXT.MAP_VIEW.BOTTOM_NAV.DISMISS_REGION_ARIA}
                        >
                            <X className="w-3.5 h-3.5"/>
                        </button>
                    </div>
                )}

                {/* Unified Bottom Floating Pill Navigation Bar (Responsive on Mobile and Desktop) */}
                <nav
                    aria-label={UI_TEXT.ACCESSIBILITY.MAIN_NAV}
                    className="relative max-w-full bg-white/92 dark:bg-[#11131a]/92 backdrop-blur-3xl border border-black/8 dark:border-white/10 shadow-[0_12px_40px_rgba(0,0,0,0.16)] dark:shadow-[0_12px_40px_rgba(0,0,0,0.6)] rounded-full transition-all duration-300 select-none overflow-hidden shrink-0"
                >
                    <div
                        className="flex w-full items-center gap-0.5 sm:gap-1.5 p-1 sm:p-1.5 px-1.5 sm:px-3 overflow-x-auto scrollbar-hide custom-scrollbar-hidden scroll-smooth touch-pan-x overscroll-x-contain">
                        {/* Brand Logo & Title (Switch to Map or Recenter on Current City) */}
                        <button
                            type="button"
                            onClick={handleRecenterCity}
                            title={
                                isYonseiPage
                                    ? UI_TEXT.MAP_VIEW.BOTTOM_NAV.MAP_VIEW_TITLE
                                    : UI_TEXT.MAP_VIEW.BOTTOM_NAV.RECENTER_CITY_TITLE(currentCity.name)
                            }
                            className="flex items-center gap-1.5 sm:gap-2 p-0.5 sm:pl-1 sm:pr-1.5 sm:py-0.5 rounded-full hover:bg-black/[0.04] dark:hover:bg-white/[0.08] transition-all select-none shrink-0 cursor-pointer active:scale-95"
                            aria-label={
                                isYonseiPage
                                    ? UI_TEXT.MAP_VIEW.BOTTOM_NAV.MAP_VIEW_TITLE
                                    : UI_TEXT.MAP_VIEW.BOTTOM_NAV.RECENTER_CITY_ARIA(APP_CONFIG.NAME, currentCity.name)
                            }
                        >
                            <div
                                className="flex items-center justify-center w-7 h-7 sm:w-7.5 sm:h-7.5 rounded-full bg-black dark:bg-white text-white dark:text-black shrink-0 shadow-xs"
                            >
                                <MapIcon className="w-3.5 h-3.5" strokeWidth={2.5} aria-hidden="true"/>
                            </div>
                            <span
                                className="hidden sm:inline text-sm sm:text-base font-black text-black dark:text-white tracking-tight shrink-0"
                            >
                                {APP_CONFIG.NAME}
                            </span>
                        </button>

                        <div className="w-px h-3.5 sm:h-4 bg-black/10 dark:bg-white/10 mx-0 sm:mx-0.5 shrink-0"/>

                        {/* Region Selector Button */}
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic("light");
                                setIsCityModalOpen(true);
                            }}
                            className={`relative flex items-center gap-0.5 sm:gap-1.5 px-2 sm:px-3 py-1.5 rounded-full text-xs sm:text-sm font-extrabold tracking-tight transition-all duration-200 cursor-pointer select-none active:scale-95 shrink-0 ${
                                hasPendingRegion
                                    ? "bg-blue-600 text-white shadow-md shadow-blue-600/25 ring-2 ring-blue-400/40"
                                    : "bg-black text-white dark:bg-white dark:text-black shadow-sm shadow-black/10 dark:shadow-white/10 hover:opacity-90"
                            }`}
                            title={
                                hasPendingRegion && detectedCity
                                    ? UI_TEXT.MAP_VIEW.BOTTOM_NAV.REGION_DETECTED_TITLE(currentCity.name, detectedCity.name)
                                    : UI_TEXT.MAP_VIEW.BOTTOM_NAV.REGION_CURRENT_TITLE(currentCity.name)
                            }
                            aria-label={`${shortCityName} · ${UI_TEXT.MAP_VIEW.BOTTOM_NAV.REGION_SELECT_ARIA}`}
                        >
                            {hasPendingRegion ? (
                                <Sparkles className="w-3.5 h-3.5 animate-pulse shrink-0"/>
                            ) : (
                                <MapPin className="w-3.5 h-3.5 stroke-[2.4] shrink-0"/>
                            )}
                            <span
                                className="whitespace-nowrap font-black max-w-[64px] sm:max-w-none truncate">{shortCityName}</span>
                            <ChevronDown className="w-3 h-3 sm:w-3.5 sm:h-3.5 opacity-75 shrink-0"/>

                            {hasPendingRegion && (
                                <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
                                    <span
                                        className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"/>
                                    <span
                                        className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500 border border-white dark:border-black"/>
                                </span>
                            )}
                        </button>

                        {/* Route Selector Button */}
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic("light");
                                setIsRoutePickerOpen(true);
                            }}
                            className={`flex items-center gap-0.5 sm:gap-1.5 px-2 sm:px-3 py-1.5 rounded-full text-xs sm:text-sm font-extrabold tracking-tight transition-all duration-200 cursor-pointer select-none active:scale-95 shrink-0 animate-fadeIn shadow-xs ${routeMeta.colorTheme.badgeBg} border ${routeMeta.colorTheme.border} ${routeMeta.colorTheme.text}`}
                            title={UI_TEXT.BOTTOM_NAV.SELECT_ROUTE_TITLE}
                        >
                            <Bus className="w-3.5 h-3.5 shrink-0"/>
                            <span
                                className="whitespace-nowrap font-black max-w-[68px] sm:max-w-none truncate">{UI_TEXT.COMMON.ROUTE_NUMBER(selectedRoute || UI_TEXT.BOTTOM_NAV.DEFAULT_ROUTE_NAME)}</span>
                            <ChevronDown className="w-3 h-3 sm:w-3.5 sm:h-3.5 opacity-70 shrink-0"/>
                        </button>

                        {/* Running Bus List & Stop Timeline Toggle Button (Mobile & Tablet: on desktop the left panel is always displayed) */}
                        <button
                            type="button"
                            onClick={handleToggleBusList}
                            className={`flex lg:hidden items-center justify-center gap-1 px-1.5 py-1.5 sm:px-2.5 sm:py-2 rounded-full transition-all duration-200 cursor-pointer select-none active:scale-90 shrink-0 ${
                                isBusListOpen
                                    ? "bg-indigo-600 text-white shadow-xs"
                                    : "hover:bg-black/[0.04] dark:hover:bg-white/[0.08]"
                            }`}
                            title={runningBuses.length > 0 ? UI_TEXT.BOTTOM_NAV.RUNNING_LIST_TITLE(selectedRoute, runningBuses.length) : UI_TEXT.NAV.BUS_LIST_LABEL}
                            aria-label={runningBuses.length > 0 ? UI_TEXT.BOTTOM_NAV.RUNNING_LIST_TITLE(selectedRoute, runningBuses.length) : UI_TEXT.NAV.BUS_LIST_LABEL}
                        >
                            <Bus
                                className={`w-4 h-4 shrink-0 stroke-[2.2] animate-fadeIn ${
                                    isBusListOpen
                                        ? "text-white"
                                        : isConnecting
                                            ? "text-amber-600 dark:text-amber-400"
                                            : runningBuses.length > 0
                                                ? "text-emerald-600 dark:text-emerald-400"
                                                : "text-slate-400 dark:text-slate-500"
                                }`}
                            />
                            {runningBuses.length > 0 && (
                                <span
                                    className={`text-[10px] font-black tabular-nums leading-none px-1 py-0.5 rounded-full ${
                                        isBusListOpen
                                            ? "bg-white/20 text-white"
                                            : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                    }`}
                                >
                                    {runningBuses.length}
                                </span>
                            )}
                        </button>

                        <div className="w-px h-3.5 sm:h-4 bg-black/10 dark:bg-white/10 mx-0 sm:mx-0.5 shrink-0"/>

                        {/* Wiki Modal Trigger (or Cancel Pin Placement when active) */}
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic("selection");
                                if (isPinPlacementMode) {
                                    onCancelAddWikiPin?.();
                                } else {
                                    onOpenWikiPinList?.();
                                }
                            }}
                            aria-label={isPinPlacementMode ? UI_TEXT.MAP_VIEW.BOTTOM_NAV.WIKI_CANCEL_ARIA : UI_TEXT.MAP_VIEW.BOTTOM_NAV.WIKI_OPEN_ARIA}
                            aria-pressed={isPinPlacementMode}
                            title={isPinPlacementMode ? UI_TEXT.MAP_VIEW.BOTTOM_NAV.WIKI_CANCEL_TITLE : UI_TEXT.MAP_VIEW.BOTTOM_NAV.WIKI_TITLE}
                            className={`inline-flex items-center gap-1 p-1.5 sm:px-2.5 sm:py-1.5 rounded-full transition-all duration-200 cursor-pointer select-none active:scale-90 shrink-0 ${
                                isPinPlacementMode
                                    ? "bg-emerald-600 text-white shadow-xs"
                                    : "text-gray-600 dark:text-gray-300 hover:text-[#003876] dark:hover:text-sky-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.08]"
                            }`}
                        >
                            {isPinPlacementMode ? (
                                <MapPinPlus className="w-4 h-4 stroke-[2.2]"/>
                            ) : (
                                <BookOpen className="w-4 h-4 stroke-[2.2]"/>
                            )}
                            <span className="hidden sm:inline text-[11px] font-black tracking-tight">
                                {isPinPlacementMode ? UI_TEXT.MAP_VIEW.BOTTOM_NAV.WIKI_CANCEL_SHORT : UI_TEXT.MAP_VIEW.BOTTOM_NAV.WIKI_TITLE}
                            </span>
                        </button>

                        {/* Settings Modal Button */}
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic("light");
                                setIsSettingsOpen(true);
                            }}
                            aria-label={UI_TEXT.MAP_VIEW.BOTTOM_NAV.SETTINGS_ARIA}
                            title={UI_TEXT.MAP_VIEW.BOTTOM_NAV.SETTINGS_TITLE}
                            className="p-1.5 sm:p-2 rounded-full text-gray-600 dark:text-gray-400 hover:text-black dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.08] transition-all duration-200 cursor-pointer select-none active:scale-90 shrink-0"
                        >
                            <Settings className="w-4 h-4 stroke-[2.2]"/>
                        </button>
                    </div>
                </nav>
            </div>
        </>
    );
}

export const BottomNav = memo(BottomNavComponent);
export default BottomNav;
