"use client";

import React from "react";
import {AlertCircle, Loader2, RefreshCw} from "lucide-react";
import type {RouteVariationStop} from "@entities/route";
import type {RouteColorConfig} from "@entities/route/routeColor";
import type {BusItem} from "@entities/bus/types";
import type {BusStop} from "@entities/station/types";
import {UI_TEXT} from "@shared/config/locale";
import {BusDrawerStopItem} from "./BusDrawerStopItem";

interface BusDrawerTimelineListProps {
    listRef: React.RefObject<HTMLDivElement | null>;
    currentStopsCount: number;
    filteredStops: RouteVariationStop[];
    stopSearchQuery: string;
    busesByStopKey: Map<string, BusItem[]>;
    selectedStopId: string | null;
    turningStop: RouteVariationStop | null;
    nearestBusVehicleNo: string | null;
    isFavoriteStop: (nodeId: string) => boolean;
    toggleFavoriteStop: (stop: BusStop) => void;
    onStopClick: (stop: RouteVariationStop) => void;
    onBusBadgeClick: (e: React.MouseEvent, lat: number, lng: number) => void;
    colorTheme?: RouteColorConfig;
    isLoadingStops?: boolean;
    stopsError?: string | null;
    onRetry?: () => void;
}

export const BusDrawerTimelineList: React.FC<BusDrawerTimelineListProps> = ({
                                                                                listRef,
                                                                                currentStopsCount,
                                                                                filteredStops,
                                                                                stopSearchQuery,
                                                                                busesByStopKey,
                                                                                selectedStopId,
                                                                                turningStop,
                                                                                nearestBusVehicleNo,
                                                                                isFavoriteStop,
                                                                                toggleFavoriteStop,
                                                                                onStopClick,
                                                                                onBusBadgeClick,
                                                                                colorTheme,
                                                                                isLoadingStops,
                                                                                stopsError,
                                                                                onRetry,
                                                                            }) => {
    const metaThemeText = colorTheme?.text;
    const showLoadingSpinner = isLoadingStops ?? !stopsError;
    return (
        <div
            ref={listRef}
            className="flex-1 overflow-y-auto overscroll-contain custom-scrollbar relative min-h-0 border-t border-slate-100 dark:border-white/[0.07] pb-3"
        >
            {currentStopsCount === 0 ? (
                showLoadingSpinner ? (
                    <div
                        className="flex flex-col items-center justify-center py-16 text-slate-400 dark:text-slate-500 gap-3">
                        <Loader2
                            className={`w-6 h-6 animate-spin ${metaThemeText || "text-blue-600 dark:text-blue-400"}`}
                        />
                        <span className="text-xs font-semibold">{UI_TEXT.MAP_VIEW.BUS_DRAWER.LOADING_STOPS}</span>
                    </div>
                ) : (
                    <div className="flex flex-col items-center justify-center px-6 py-14 text-center gap-3">
                        <div
                            className="w-10 h-10 rounded-full bg-slate-100 dark:bg-white/[0.06] flex items-center justify-center text-slate-500 dark:text-slate-400">
                            <AlertCircle className="w-5 h-5" aria-hidden="true"/>
                        </div>
                        <div className="flex flex-col gap-1">
                            <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                                {stopsError ? "정류장 정보를 불러오지 못했습니다" : "정류장 정보가 없습니다"}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                                {stopsError || "응답이 지연되고 있습니다. 잠시 후 다시 시도해 주세요."}
                            </p>
                        </div>
                        {onRetry && (
                            <button
                                type="button"
                                onClick={onRetry}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 mt-1 rounded-full text-xs font-bold bg-slate-900 text-white dark:bg-white dark:text-slate-900 hover:opacity-90 active:scale-95 transition cursor-pointer shadow-xs min-h-[36px]"
                            >
                                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true"/>
                                <span>{UI_TEXT.COMMON.RETRY}</span>
                            </button>
                        )}
                    </div>
                )
            ) : filteredStops.length === 0 ? (
                <div className="text-center py-12 text-slate-400 dark:text-slate-500 text-xs">
                    {stopSearchQuery
                        ? UI_TEXT.MAP_VIEW.BUS_DRAWER.EMPTY_SEARCH_STOPS(stopSearchQuery)
                        : UI_TEXT.MAP_VIEW.BUS_DRAWER.EMPTY_DIRECTION_STOPS}
                </div>
            ) : (
                filteredStops.map((stop, index) => {
                    const stopKey = `${stop.nodeid}-${stop.nodeord ?? ""}`;
                    const busesHere = busesByStopKey.get(stopKey) || [];
                    const isFirst = index === 0;
                    const isLast = index === filteredStops.length - 1;
                    const isSelected = selectedStopId === stop.nodeid;
                    const isTurning = Boolean(
                        turningStop &&
                        turningStop.nodeid === stop.nodeid &&
                        turningStop.nodeord === stop.nodeord
                    );
                    const isFav = isFavoriteStop(stop.nodeid);

                    return (
                        <BusDrawerStopItem
                            key={stopKey}
                            stop={stop}
                            isFirst={isFirst}
                            isLast={isLast}
                            isSelected={isSelected}
                            isTurningStop={isTurning}
                            isFavStop={isFav}
                            busesHere={busesHere}
                            nearestBusVehicleNo={nearestBusVehicleNo}
                            colorTheme={colorTheme}
                            onStopClick={onStopClick}
                            onBusBadgeClick={onBusBadgeClick}
                            onToggleFavorite={toggleFavoriteStop}
                        />
                    );
                })
            )}
        </div>
    );
};
