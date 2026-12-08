"use client";

import React from "react";
import {
    ArrowLeftRight,
    BusFront,
    ChevronDown,
    ChevronUp,
    ExternalLink,
    Info,
    MapPin,
    MapPinned,
    Star,
    X
} from "lucide-react";
import type {BusStop} from "@entities/station/types";
import {BusStopPopup, getKakaoRoadviewUrl} from "@entities/station";
import {UI_TEXT} from "@shared/config/locale";

export interface BusStopDetailHeaderProps {
    stop: BusStop;
    isRouteStop: boolean;
    isFavorite: boolean;
    accentColor: string;
    accentTextClass?: string;
    cityName?: string;
    variant: "desktop" | "mobile";
    isCollapsed?: boolean;
    onToggleCollapse?: () => void;
    onToggleFavorite?: (stop: BusStop) => void;
    onClose: () => void;
    pairedOppositeStop?: BusStop | null;
    onSelectOppositeStop?: (stop: BusStop) => void;
}

export const BusStopOppositeStopBanner: React.FC<{
    pairedOppositeStop: BusStop;
    accentTextClass?: string;
    onSelect: (stop: BusStop) => void;
    className?: string;
}> = ({
          pairedOppositeStop,
          accentTextClass = "text-blue-500 dark:text-blue-400",
          onSelect,
          className = "",
      }) => (
    <button
        type="button"
        onClick={() => onSelect(pairedOppositeStop)}
        className={`w-full inline-flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 text-xs font-bold border border-black/5 dark:border-white/10 transition-all cursor-pointer active:scale-98 group/opp ${className}`}
        title={UI_TEXT.STOP_POPUP.OPPOSITE_STOP_TITLE(pairedOppositeStop.nodenm)}
    >
        <div className="flex items-center gap-1.5 min-w-0">
            <ArrowLeftRight className={`w-3.5 h-3.5 ${accentTextClass} shrink-0`}/>
            <span className="text-slate-500 dark:text-slate-400 font-medium">
                {UI_TEXT.STOP_POPUP.OPPOSITE_LABEL}
            </span>
            <span className="font-extrabold truncate text-slate-900 dark:text-white">
                {pairedOppositeStop.nodenm}
            </span>
            {pairedOppositeStop.nodeno && (
                <span className="font-mono text-[10px] text-slate-400 shrink-0">
                    ({pairedOppositeStop.nodeno})
                </span>
            )}
        </div>
        <span
            className={`text-[10px] font-black ${accentTextClass} shrink-0 group-hover/opp:translate-x-0.5 transition-transform`}>
            {UI_TEXT.STOP_POPUP.SWITCH_ACTION}
        </span>
    </button>
);

export const BusStopDetailHeader: React.FC<BusStopDetailHeaderProps> = ({
                                                                            stop,
                                                                            isRouteStop,
                                                                            isFavorite,
                                                                            accentColor,
                                                                            accentTextClass = "text-blue-500 dark:text-blue-400",
                                                                            cityName,
                                                                            variant,
                                                                            isCollapsed = false,
                                                                            onToggleCollapse,
                                                                            onToggleFavorite,
                                                                            onClose,
                                                                            pairedOppositeStop,
                                                                            onSelectOppositeStop,
                                                                        }) => {
    const isDesktop = variant === "desktop";
    const iconBg = isRouteStop ? accentColor : isFavorite ? "#f59e0b" : "#475569";

    const actionButtons = (
        <div
            className={`flex items-center gap-1 shrink-0 ${isDesktop ? "ml-2" : ""}`}
            onClick={isDesktop ? (e) => e.stopPropagation() : undefined}
        >
            {stop.gpslati && stop.gpslong && (
                <a
                    href={getKakaoRoadviewUrl(stop.gpslati, stop.gpslong)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1.5 rounded-full bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-200 dark:hover:bg-white/15 transition cursor-pointer active:scale-90"
                    title={UI_TEXT.STOP_POPUP.KAKAO_ROADVIEW_TITLE}
                    aria-label={UI_TEXT.STOP_POPUP.KAKAO_ROADVIEW_TITLE}
                >
                    <ExternalLink className="w-3.5 h-3.5"/>
                </a>
            )}
            {onToggleFavorite && (
                <button
                    type="button"
                    onClick={() => onToggleFavorite(stop)}
                    className={`p-1.5 rounded-full border transition cursor-pointer active:scale-90 ${
                        isFavorite
                            ? "bg-amber-500/15 border-amber-500/40 text-amber-500"
                            : "bg-slate-100 dark:bg-white/10 border-transparent text-slate-400 hover:text-amber-500"
                    }`}
                    title={
                        isDesktop
                            ? (isFavorite ? UI_TEXT.MAP_VIEW.BUS_DRAWER.SPLIT_FAV_REMOVE : UI_TEXT.MAP_VIEW.BUS_DRAWER.SPLIT_FAV_ADD)
                            : (isFavorite ? UI_TEXT.STOP_POPUP.FAVORITE_REMOVE_TITLE : UI_TEXT.STOP_POPUP.FAVORITE_ADD_TITLE)
                    }
                    aria-label={
                        isDesktop
                            ? UI_TEXT.MAP_VIEW.BUS_DRAWER.FAVORITE_LABEL
                            : (isFavorite ? UI_TEXT.STOP_POPUP.FAVORITE_REMOVE_TITLE : UI_TEXT.STOP_POPUP.FAVORITE_ADD_TITLE)
                    }
                >
                    <Star className={`w-3.5 h-3.5 ${isFavorite ? "fill-amber-400" : ""}`}/>
                </button>
            )}
            {isDesktop && onToggleCollapse && (
                <button
                    type="button"
                    onClick={onToggleCollapse}
                    className="p-1.5 rounded-full bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/15 transition cursor-pointer active:scale-90"
                    title={isCollapsed ? UI_TEXT.MAP_VIEW.BUS_DRAWER.EXPAND_ARRIVAL : UI_TEXT.MAP_VIEW.BUS_DRAWER.COLLAPSE_ARRIVAL}
                    aria-label={isCollapsed ? UI_TEXT.MAP_VIEW.BUS_DRAWER.EXPAND_ARRIVAL : UI_TEXT.MAP_VIEW.BUS_DRAWER.COLLAPSE_ARRIVAL}
                >
                    {isCollapsed ? <ChevronUp className="w-3.5 h-3.5"/> : <ChevronDown className="w-3.5 h-3.5"/>}
                </button>
            )}
            <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-full bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/15 transition cursor-pointer active:scale-90"
                title={isDesktop ? UI_TEXT.MAP_VIEW.BUS_DRAWER.CLOSE_SPLIT_TITLE : UI_TEXT.STOP_POPUP.CLOSE_POPUP_TITLE}
                aria-label={isDesktop ? UI_TEXT.MAP_VIEW.BUS_DRAWER.CLOSE_SPLIT_ARIA : UI_TEXT.STOP_POPUP.CLOSE_POPUP_ARIA}
            >
                <X className="w-3.5 h-3.5"/>
            </button>
        </div>
    );

    if (isDesktop) {
        return (
            <div
                onClick={isCollapsed && onToggleCollapse ? onToggleCollapse : undefined}
                className={`flex items-start justify-between px-4 py-3 border-b border-slate-200/80 dark:border-white/10 shrink-0 bg-slate-50/70 dark:bg-white/[0.03] ${
                    isCollapsed ? "cursor-pointer hover:bg-slate-100/80 dark:hover:bg-white/[0.06]" : ""
                }`}
            >
                <div className="flex items-start gap-3 min-w-0">
                    <div
                        className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                        style={{backgroundColor: iconBg}}
                    >
                        {isRouteStop ? <MapPinned size={18} strokeWidth={2.5}/> : <MapPin size={18} strokeWidth={2.5}/>}
                    </div>
                    <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                                className="px-1.5 py-0.2 rounded-md text-[9px] font-black text-white"
                                style={{backgroundColor: isRouteStop ? accentColor : "#64748b"}}
                            >
                                {isRouteStop ? UI_TEXT.STOP_POPUP.CURRENT_ROUTE : UI_TEXT.STOP_POPUP.NEARBY_STOP}
                            </span>
                            {cityName && (
                                <span className="text-[10px] font-extrabold text-slate-500 dark:text-slate-400">
                                    {cityName}
                                </span>
                            )}
                        </div>
                        <h3
                            className="truncate text-lg font-black text-slate-900 dark:text-white mt-0.5 leading-tight"
                            title={stop.nodenm}
                        >
                            {stop.nodenm}
                        </h3>
                        <div className="flex items-center gap-1.5 mt-1 text-slate-500 dark:text-slate-400 text-xs">
                            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                                ID
                            </span>
                            <span className="font-mono font-bold text-[11px]">
                                {stop.nodeno || UI_TEXT.STOP_POPUP.UNASSIGNED_ID}
                            </span>
                        </div>
                    </div>
                </div>
                {actionButtons}
            </div>
        );
    }

    return (
        <div
            className="relative overflow-hidden bg-transparent px-5 pt-1.5 pb-3.5 text-black dark:text-white border-b border-black/5 dark:border-white/5 shrink-0">
            <div className="absolute -right-4 -top-4 opacity-5 pointer-events-none">
                <BusFront size={100} strokeWidth={1}/>
            </div>

            <div className="relative z-10 flex flex-col gap-2.5">
                <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-3 min-w-0">
                        <div
                            className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
                            style={{backgroundColor: iconBg}}
                        >
                            {isRouteStop ? <MapPinned size={18} strokeWidth={2.5}/> :
                                <MapPin size={18} strokeWidth={2.5}/>}
                        </div>
                        <div className="flex flex-col min-w-0 overflow-hidden">
                            <div className="flex items-center gap-1.5 flex-wrap">
                                <h3 className="truncate text-base sm:text-lg font-extrabold leading-tight tracking-tight text-slate-900 dark:text-white">
                                    {stop.nodenm}
                                </h3>
                                <span
                                    className="px-1.5 py-0.2 rounded-md text-[9px] font-black text-white shrink-0"
                                    style={{backgroundColor: isRouteStop ? accentColor : "#64748b"}}
                                >
                                    {isRouteStop ? UI_TEXT.STOP_POPUP.CURRENT_ROUTE : UI_TEXT.STOP_POPUP.NEARBY_STOP}
                                </span>
                            </div>
                            <div className="flex items-center gap-1.5 mt-1 text-gray-500 dark:text-gray-400">
                                <span className="text-[10px] font-bold uppercase tracking-widest">
                                    {UI_TEXT.STOP_POPUP.STATION_ID_LABEL}
                                </span>
                                <span className="text-[11px] font-mono font-semibold">
                                    {stop.nodeno || UI_TEXT.STOP_POPUP.STATION_ID_FALLBACK}
                                </span>
                            </div>
                        </div>
                    </div>

                    {actionButtons}
                </div>

                {pairedOppositeStop && onSelectOppositeStop && (
                    <BusStopOppositeStopBanner
                        pairedOppositeStop={pairedOppositeStop}
                        accentTextClass={accentTextClass}
                        onSelect={onSelectOppositeStop}
                        className="mt-1"
                    />
                )}
            </div>
        </div>
    );
};

export interface BusStopDetailBodyProps {
    stopId: string;
    cityCode: string;
    currentRouteName: string;
    onRouteChange?: (routeName: string) => void;
    variant: "desktop" | "mobile";
}

export const BusStopDetailBody: React.FC<BusStopDetailBodyProps> = ({
                                                                        stopId,
                                                                        cityCode,
                                                                        currentRouteName,
                                                                        onRouteChange,
                                                                        variant,
                                                                    }) => {
    const isDesktop = variant === "desktop";

    return (
        <>
            <div
                className={
                    isDesktop
                        ? "flex-1 min-h-0 overflow-y-auto custom-scrollbar p-1"
                        : "relative flex-1 min-h-30 overflow-y-auto overscroll-contain custom-scrollbar bg-transparent"
                }
            >
                <BusStopPopup
                    stopId={stopId}
                    cityCode={cityCode}
                    currentRouteName={currentRouteName}
                    onRouteChange={onRouteChange}
                />
            </div>

            {isDesktop ? (
                <div
                    className="px-4 py-2 bg-slate-50 dark:bg-white/[0.02] border-t border-slate-200/80 dark:border-white/10 flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500 font-medium shrink-0">
                    <Info className="w-3.5 h-3.5 text-slate-400 shrink-0"/>
                    <span>{UI_TEXT.MAP_VIEW.BUS_DRAWER.ARRIVAL_REFRESH_NOTE}</span>
                </div>
            ) : (
                <div
                    className="flex items-center justify-center border-t border-black/5 dark:border-white/5 bg-gray-50/50 dark:bg-white/5 py-2.5 px-4 shrink-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-400">
                        <Info size={14}/>
                        <span>{UI_TEXT.BUS_ITEM.CLICK_ROUTE_FOR_INFO}</span>
                    </div>
                </div>
            )}
        </>
    );
};

export interface BusStopDetailPanelProps {
    stop: BusStop;
    cityCode: string;
    currentRouteName: string;
    isRouteStop: boolean;
    isFavorite: boolean;
    accentColor: string;
    accentTextClass?: string;
    cityName?: string;
    pairedOppositeStop?: BusStop | null;
    isCollapsed?: boolean;
    onToggleCollapse?: () => void;
    onToggleFavorite?: (stop: BusStop) => void;
    onSelectOppositeStop?: (stop: BusStop) => void;
    onRouteChange?: (routeName: string) => void;
    onClose: () => void;
}

/**
 * Unified Bus Stop arrival details panel shared by DesktopSplitStopView (inline)
 * and BusStopBottomSheet (via BusStopDetailHeader / BusStopDetailBody).
 */
export const BusStopDetailPanel: React.FC<BusStopDetailPanelProps> = ({
                                                                          stop,
                                                                          cityCode,
                                                                          currentRouteName,
                                                                          isRouteStop,
                                                                          isFavorite,
                                                                          accentColor,
                                                                          accentTextClass = "text-blue-500 dark:text-blue-400",
                                                                          cityName,
                                                                          pairedOppositeStop,
                                                                          isCollapsed = false,
                                                                          onToggleCollapse,
                                                                          onToggleFavorite,
                                                                          onSelectOppositeStop,
                                                                          onRouteChange,
                                                                          onClose,
                                                                      }) => (
    <div className="w-full h-full flex flex-col overflow-hidden">
        <BusStopDetailHeader
            stop={stop}
            isRouteStop={isRouteStop}
            isFavorite={isFavorite}
            accentColor={accentColor}
            accentTextClass={accentTextClass}
            cityName={cityName}
            variant="desktop"
            isCollapsed={isCollapsed}
            onToggleCollapse={onToggleCollapse}
            onToggleFavorite={onToggleFavorite}
            onClose={onClose}
        />

        {!isCollapsed && (
            <>
                {pairedOppositeStop && onSelectOppositeStop && (
                    <div
                        className="px-4 py-1.5 border-b border-slate-200/80 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02] shrink-0">
                        <BusStopOppositeStopBanner
                            pairedOppositeStop={pairedOppositeStop}
                            accentTextClass={accentTextClass}
                            onSelect={onSelectOppositeStop}
                        />
                    </div>
                )}

                <BusStopDetailBody
                    stopId={stop.nodeid}
                    cityCode={cityCode}
                    currentRouteName={currentRouteName}
                    onRouteChange={onRouteChange}
                    variant="desktop"
                />
            </>
        )}
    </div>
);
