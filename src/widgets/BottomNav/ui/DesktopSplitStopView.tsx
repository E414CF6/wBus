"use client";

import React, {useCallback} from "react";
import type {RouteColorConfig} from "@entities/route/routeColor";
import type {BusStop} from "@entities/station/types";
import {useAppMapContext} from "@shared/context/AppMapContext";
import {BusStopDetailPanel} from "@widgets/MapContainer/ui/BusStopDetailPanel";

interface DesktopSplitStopViewProps {
    selectedStop: BusStop;
    isSelectedStopRouteStop: boolean;
    pairedOppositeStop?: BusStop | null;
    isFavoriteStop: (nodeid: string) => boolean;
    toggleFavoriteStop: (stop: BusStop) => void;
    onClose: () => void;
    onSelectStop: (stop: BusStop) => void;
    colorTheme?: RouteColorConfig;
    cityName?: string;
    selectedRoute: string;
    currentCityCode: string;
    onRouteChange?: (routeName: string) => void;
    isCollapsed?: boolean;
    onToggleCollapse?: () => void;
}

export const DesktopSplitStopView: React.FC<DesktopSplitStopViewProps> = ({
                                                                              selectedStop,
                                                                              isSelectedStopRouteStop,
                                                                              pairedOppositeStop,
                                                                              isFavoriteStop,
                                                                              toggleFavoriteStop,
                                                                              onClose,
                                                                              onSelectStop,
                                                                              colorTheme,
                                                                              cityName,
                                                                              selectedRoute,
                                                                              currentCityCode,
                                                                              onRouteChange,
                                                                              isCollapsed = false,
                                                                              onToggleCollapse,
                                                                          }) => {
    const {map} = useAppMapContext();

    const handleSelectOppositeStop = useCallback(
        (oppStop: BusStop) => {
            onSelectStop(oppStop);
            if (map && oppStop.gpslong && oppStop.gpslati) {
                map.flyTo({
                    center: [oppStop.gpslong, oppStop.gpslati],
                    duration: 400,
                });
            }
        },
        [map, onSelectStop]
    );

    return (
        <div
            className={`w-full border-t border-slate-200/80 dark:border-white/10 flex flex-col overflow-hidden bg-white dark:bg-[#11131a] transition-all duration-300 animate-fadeIn select-none ${
                isCollapsed
                    ? "h-14 min-h-[56px] flex-none"
                    : "flex-[48] h-[48%] min-h-[260px]"
            }`}
        >
            <BusStopDetailPanel
                stop={selectedStop}
                cityCode={currentCityCode}
                currentRouteName={selectedRoute}
                isRouteStop={isSelectedStopRouteStop}
                isFavorite={isFavoriteStop(selectedStop.nodeid)}
                accentColor={colorTheme?.main ?? "#2563eb"}
                accentTextClass={colorTheme?.text ?? "text-blue-500 dark:text-blue-400"}
                cityName={cityName}
                pairedOppositeStop={pairedOppositeStop}
                isCollapsed={isCollapsed}
                onToggleCollapse={onToggleCollapse}
                onToggleFavorite={toggleFavoriteStop}
                onSelectOppositeStop={handleSelectOppositeStop}
                onRouteChange={onRouteChange}
                onClose={onClose}
            />
        </div>
    );
};
