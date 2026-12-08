import React, {memo, useCallback, useEffect, useState} from "react";
import {Marker} from "react-map-gl/maplibre";
import {BusFront, Star} from "lucide-react";
import type {BusStop} from "@entities/station/types";
import {useIsDesktop} from "@shared/ui/useIsDesktop";
import {useAppMapContext} from "@shared/context/AppMapContext";
import {useMapUIActions} from "@shared/context/MapUIContext";
import {UI_TEXT} from "@shared/config/locale";
import {BusStopBottomSheet} from "./BusStopBottomSheet";

export interface BusStopMarkerItemProps {
    stop: BusStop;
    cityCode: string;
    currentRouteName: string;
    isRouteStop?: boolean;
    isFavorite?: boolean;
    onToggleFavorite?: (stop: BusStop) => void;
    onRouteChange?: (routeName: string) => void;
    pairedOppositeStop?: BusStop | null;
    onSelectOppositeStop?: (stop: BusStop) => void;
    color?: string;
    initialOpen?: boolean;
    onClearInitialOpen?: () => void;
}

export const BusStopMarkerItem = memo<BusStopMarkerItemProps>(({
                                                                   stop,
                                                                   cityCode,
                                                                   currentRouteName,
                                                                   isRouteStop = true,
                                                                   isFavorite = false,
                                                                   onToggleFavorite,
                                                                   onRouteChange,
                                                                   pairedOppositeStop = null,
                                                                   onSelectOppositeStop,
                                                                   color = "#059669",
                                                                   initialOpen = false,
                                                                   onClearInitialOpen,
                                                               }) => {
    const isDesktop = useIsDesktop();
    const {map} = useAppMapContext();
    const {focusStop, closeBusList} = useMapUIActions();
    const [isHovered, setIsHovered] = useState(false);

    const isOpen = !isDesktop && initialOpen;

    // Ensure mobile bus list closes whenever a stop detail sheet opens
    useEffect(() => {
        if (isOpen) {
            closeBusList();
        }
    }, [isOpen, closeBusList]);

    const handleMarkerClick = useCallback((e: { originalEvent?: Event }) => {
        if (e.originalEvent) {
            e.originalEvent.stopPropagation();
        }
        if (isDesktop) {
            focusStop(stop, {openBusList: true});
            return;
        }

        focusStop(stop, {closeBusList: true});

        if (map && stop.gpslong && stop.gpslati) {
            map.easeTo({
                center: [stop.gpslong, stop.gpslati],
                offset: [0, -120],
                duration: 350,
            });
        }
    }, [isDesktop, focusStop, stop, map]);

    const handlePopupClose = useCallback(() => {
        onClearInitialOpen?.();
    }, [onClearInitialOpen]);

    // Close on Escape key
    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                handlePopupClose();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isOpen, handlePopupClose]);

    const handleSelectRouteFromPopup = useCallback(
        (nextRoute: string) => {
            onClearInitialOpen?.();
            onRouteChange?.(nextRoute);
        },
        [onRouteChange, onClearInitialOpen]
    );

    const borderColor = isFavorite ? "#f59e0b" : isRouteStop ? color : "#64748b";
    const effectiveZIndex = isHovered || isOpen ? 50 : isFavorite ? 22 : isRouteStop ? 18 : 12;

    return (
        <>
            <Marker
                longitude={stop.gpslong}
                latitude={stop.gpslati}
                onClick={handleMarkerClick}
                anchor="center"
                style={{pointerEvents: "auto", cursor: "pointer", zIndex: effectiveZIndex}}
            >
                <div
                    className="relative flex items-center justify-center select-none group"
                    onMouseEnter={() => setIsHovered(true)}
                    onMouseLeave={() => setIsHovered(false)}
                >
                    {isRouteStop ? (
                        <div
                            title={UI_TEXT.MAP_VIEW.STOP_MARKER.ROUTE_STOP_TITLE(stop.nodenm)}
                            className={`relative flex items-center justify-center w-6 h-6 rounded-lg text-white shadow-md border-2 group-hover:scale-110 transition-transform cursor-pointer shrink-0 z-10 before:absolute before:-inset-2 before:content-[''] ${
                                isFavorite ? "border-amber-300 ring-2 ring-amber-400/60" : "border-white/95 dark:border-slate-900"
                            }`}
                            style={{backgroundColor: color}}
                        >
                            <BusFront className="w-3.5 h-3.5 fill-current"/>
                            {isFavorite && (
                                <span
                                    className="absolute -top-1.5 -right-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow-xs border border-white">
                                    <Star className="w-2 h-2 fill-current"/>
                                </span>
                            )}
                        </div>
                    ) : isFavorite ? (
                        <div
                            title={UI_TEXT.MAP_VIEW.STOP_MARKER.FAVORITE_STOP_TITLE(stop.nodenm)}
                            className="relative flex items-center justify-center w-6 h-6 rounded-lg bg-amber-500 text-white shadow-md border-2 border-white dark:border-slate-900 group-hover:scale-110 transition-transform cursor-pointer shrink-0 z-10 ring-2 ring-amber-400/50 before:absolute before:-inset-2 before:content-['']"
                        >
                            <Star className="w-3.5 h-3.5 fill-current"/>
                        </div>
                    ) : (
                        <div
                            title={UI_TEXT.MAP_VIEW.STOP_MARKER.NEARBY_STOP_TITLE(stop.nodenm)}
                            className="flex items-center justify-center w-4 h-4 rounded-full bg-white/95 dark:bg-slate-800/95 shadow-sm border-[1.5px] border-slate-400 dark:border-slate-500 opacity-90 group-hover:opacity-100 group-hover:scale-125 group-hover:border-blue-500 transition-all cursor-pointer shrink-0 z-10 before:absolute before:-inset-2 before:content-['']"
                        >
                            <div
                                className="w-1.5 h-1.5 rounded-full bg-slate-500 dark:bg-slate-300 group-hover:bg-blue-500"/>
                        </div>
                    )}

                    {isHovered || isOpen || isFavorite ? (
                        <div
                            className="absolute left-full ml-1.5 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-lg bg-white/95 dark:bg-slate-900/95 shadow-md backdrop-blur-md pointer-events-auto whitespace-nowrap group-hover:scale-105 transition-all z-20 flex items-center gap-1.5"
                            style={{
                                border: `1.25px solid ${borderColor}`,
                            }}
                        >
                            {isFavorite && <Star
                                className="w-2.5 h-2.5 text-amber-500 dark:text-amber-400 fill-amber-500 dark:fill-amber-400 shrink-0"/>}
                            <span
                                className="text-slate-900 dark:text-slate-50 font-bold text-[11px] sm:text-[12px] tracking-tight leading-none">
                                {stop.nodenm}
                            </span>
                        </div>
                    ) : (
                        <div
                            className="absolute left-full ml-1.5 top-1/2 -translate-y-1/2 pointer-events-auto whitespace-nowrap z-20 flex items-center gap-1"
                        >
                            <span
                                className={`wbus-stop-label-halo font-bold text-[11px] sm:text-[12px] tracking-tight leading-none ${
                                    isRouteStop
                                        ? "text-slate-900 dark:text-slate-50"
                                        : "text-slate-600 dark:text-slate-300"
                                }`}
                            >
                                {stop.nodenm}
                            </span>
                        </div>
                    )}
                </div>
            </Marker>

            <BusStopBottomSheet
                isOpen={isOpen}
                stop={stop}
                cityCode={cityCode}
                currentRouteName={currentRouteName}
                isRouteStop={isRouteStop}
                isFavorite={isFavorite}
                color={color}
                pairedOppositeStop={pairedOppositeStop}
                onToggleFavorite={onToggleFavorite}
                onSelectOppositeStop={onSelectOppositeStop}
                onSelectRoute={handleSelectRouteFromPopup}
                onClose={handlePopupClose}
            />
        </>
    );
});

BusStopMarkerItem.displayName = "BusStopMarkerItem";
