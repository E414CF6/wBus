"use client";

import React, {memo, useCallback, useEffect, useMemo, useState} from "react";
import {Marker} from "react-map-gl/maplibre";
import {Clock, RotateCw} from "lucide-react";

import {type RouteVariation, type RouteVariationStop, useRouteVariations} from "@entities/route";
import {type BusRoute, getUpcomingDepartures, resolveActiveScheduleVariant, useSchedule} from "@entities/schedule";
import {useAppMapContext} from "@shared/context/AppMapContext";
import {useMapUIActions} from "@shared/context/MapUIContext";
import {UI_TEXT} from "@shared/config/locale";
import {getCityFeatures} from "@entities/city";
import type {DayMode} from "@shared/types/navigation";
import {type RegisteredMapPin, usePublishMapPinObstacles} from "./lib/pinOverlapLayout";

// ----------------------------------------------------------------------
// Helper to safely format terminus names (strip 차고지, (시내방면), etc.)
// ----------------------------------------------------------------------

export function formatTerminalStopName(name: string): string {
    return name
        .replace(/\s*(종점|차고지|승강장)$/, "")
        .replace(/\s*\((시내방면|교내|종점|회차)\)$/, "")
        .trim();
}

// ----------------------------------------------------------------------
// Helper to safely identify turnaround stop
// ----------------------------------------------------------------------

export function resolveTurnaroundStop(
    variant: RouteVariation | null,
    stops: RouteVariationStop[],
    destHint?: string
): RouteVariationStop | null {
    if (variant?.turningStop && variant.turningStop.gpslati > 0 && variant.turningStop.gpslong > 0) {
        return variant.turningStop;
    }

    // 1. Explicit station name contains "회차"
    const explicit = stops.find(
        (s) => s.nodenm && s.nodenm.includes("회차") && s.gpslati > 0 && s.gpslong > 0
    );
    if (explicit) return explicit;

    // 2. Outbound to Inbound transition (ud 0 -> 1)
    for (let i = 0; i < stops.length - 1; i++) {
        if (stops[i].updowncd === 0 && stops[i + 1].updowncd === 1) {
            if (stops[i].gpslati > 0 && stops[i].gpslong > 0) {
                return stops[i];
            }
        }
    }

    // 3. Match destination hint from timetable
    if (destHint) {
        const cleanHint = destHint.replace(/종점|차고지|승강장/g, "").trim();
        if (cleanHint.length >= 2) {
            const matched = stops.find(
                (s) => s.nodenm && s.nodenm.includes(cleanHint) && s.gpslati > 0 && s.gpslong > 0
            );
            if (matched) return matched;
        }
    }

    // 4. Middle stop if circular
    if (stops.length > 2) {
        const mid = stops[Math.floor(stops.length / 2)];
        if (mid && mid.gpslati > 0 && mid.gpslong > 0) return mid;
    }

    // 5. Last stop if different from first
    if (stops.length > 1) {
        const last = stops[stops.length - 1];
        if (last && last.gpslati > 0 && last.gpslong > 0 && last.nodeid !== stops[0]?.nodeid) {
            return last;
        }
    }

    return null;
}

// ----------------------------------------------------------------------
// Types
// ----------------------------------------------------------------------

export interface TimetablePinMarkerProps {
    routeName: string;
    cityCode?: string;
    onOpenScheduleModal?: (docOrSubTab?: string, initialLocation?: "origin" | "dest") => void;
    enabled?: boolean;
    dayMode?: DayMode;
    isTodayWeekendOrHoliday?: boolean;
}

type TerminalRole = "ORIGIN" | "DEST";

interface TerminusPinProps {
    role: TerminalRole;
    stop: RouteVariationStop;
    formattedName: string;
    nextDeparture: { timeStr: string; waitMins: number } | null;
    onOpen: (role: TerminalRole) => void;
}

const TERMINUS_STYLES: Record<TerminalRole, {
    ring: string;
    border: string;
    badgeBg: string;
    labelText: string;
    waitText: string;
    dotBg: string;
}> = {
    ORIGIN: {
        ring: "focus-visible:ring-blue-500",
        border: "border-blue-500/35 dark:border-blue-400/35",
        badgeBg: "bg-blue-600",
        labelText: "text-blue-600 dark:text-blue-400",
        waitText: "text-blue-600 dark:text-blue-300",
        dotBg: "bg-blue-600",
    },
    DEST: {
        ring: "focus-visible:ring-amber-500",
        border: "border-amber-500/35 dark:border-amber-400/35",
        badgeBg: "bg-amber-500",
        labelText: "text-amber-600 dark:text-amber-400",
        waitText: "text-amber-600 dark:text-amber-300",
        dotBg: "bg-amber-500",
    },
};

const TerminusPin: React.FC<TerminusPinProps> = memo(({role, stop, formattedName, nextDeparture, onOpen}) => {
    const styles = TERMINUS_STYLES[role];
    const isOrigin = role === "ORIGIN";

    return (
        <Marker
            longitude={stop.gpslong}
            latitude={stop.gpslati}
            anchor="bottom"
            style={{zIndex: 38, pointerEvents: "auto", cursor: "pointer"}}
            onClick={(e) => {
                e.originalEvent?.stopPropagation();
                onOpen(role);
            }}
        >
            <div
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        e.stopPropagation();
                        onOpen(role);
                    }
                }}
                className={`relative flex flex-col items-center select-none group transition-transform duration-200 hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 ${styles.ring} rounded-full`}
                title={isOrigin ? UI_TEXT.TIMETABLE.PIN_ORIGIN_TITLE(stop.nodenm) : UI_TEXT.TIMETABLE.PIN_DEST_TITLE(stop.nodenm)}
            >
                <span className="sr-only"> ({stop.nodenm})</span>
                {/* Pin Pill Label */}
                <div
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full shadow-lg border backdrop-blur-xl bg-white/94 dark:bg-slate-900/94 text-slate-900 dark:text-slate-50 ${styles.border} shadow-slate-900/12 dark:shadow-black/50 ring-1 ring-black/5 dark:ring-white/10`}
                >
                    <div
                        className={`flex items-center justify-center w-5 h-5 rounded-full ${styles.badgeBg} text-white shrink-0 shadow-2xs`}
                    >
                        {isOrigin ? (
                            <Clock className="w-2.5 h-2.5 stroke-[2.5]"/>
                        ) : (
                            <RotateCw className="w-2.5 h-2.5 stroke-[2.5]"/>
                        )}
                    </div>
                    <div className="flex flex-col text-left leading-tight">
                        <span className={`text-[9px] uppercase font-extrabold tracking-wider ${styles.labelText}`}>
                            {isOrigin ? UI_TEXT.TIMETABLE.PIN_ORIGIN_LABEL : UI_TEXT.TIMETABLE.PIN_DEST_LABEL}
                        </span>
                        <span
                            className="font-extrabold text-[11px] max-w-[110px] truncate text-slate-900 dark:text-white">
                            {formattedName}
                        </span>
                    </div>
                    {nextDeparture && (
                        <div
                            className="ml-1 pl-1.5 border-l border-slate-200 dark:border-white/15 flex flex-col items-end leading-none">
                            <span className="font-mono font-black text-[11px] text-slate-900 dark:text-white">
                                {nextDeparture.timeStr}
                            </span>
                            <span className={`text-[9px] font-bold ${styles.waitText}`}>
                                {nextDeparture.waitMins <= 0
                                    ? UI_TEXT.BUS_ITEM.DEPARTING_SOON
                                    : UI_TEXT.TIME.WAIT_MINUTES_AFTER(nextDeparture.waitMins)}
                            </span>
                        </div>
                    )}
                </div>

                {/* Downward Pointer Triangle */}
                <div
                    className="w-0 h-0 border-l-[5px] border-r-[5px] border-t-[6px] border-l-transparent border-r-transparent border-t-white/95 dark:border-t-slate-900/95 -mt-px"/>

                {/* Ground Beacon Dot */}
                <div className="relative flex items-center justify-center w-2.5 h-2.5 -mt-0.5">
                    <span
                        className={`relative inline-flex rounded-full h-2 w-2 border-[1.5px] border-white dark:border-slate-950 shadow-xs ${styles.dotBg}`}/>
                </div>
            </div>
        </Marker>
    );
});
TerminusPin.displayName = "TerminusPin";

// ----------------------------------------------------------------------
// Component
// ----------------------------------------------------------------------

export const TimetablePinMarker = memo(function TimetablePinMarker({
                                                                       routeName,
                                                                       cityCode = "32020",
                                                                       onOpenScheduleModal,
                                                                       enabled = true,
                                                                       dayMode = "AUTO",
                                                                       isTodayWeekendOrHoliday,
                                                                   }: TimetablePinMarkerProps) {
    const {map} = useAppMapContext();
    const {closeStopPopups} = useMapUIActions();
    const {hasDetailedTimetable} = getCityFeatures(cityCode);

    // 1. Fetch Route Variations (stops & turning points)
    const {variations} = useRouteVariations(routeName, enabled, cityCode);
    const primaryVariant = variations?.[0] ?? null;
    const stops = useMemo(() => primaryVariant?.stops ?? [], [primaryVariant?.stops]);

    // 2. Fetch Timetable Schedules
    const {routes: scheduleRoutes} = useSchedule(enabled && hasDetailedTimetable);

    // Matching timetable variants for current route
    const routeSchedules = useMemo(
        () => (scheduleRoutes ? scheduleRoutes.filter((r) => r.routeNo === routeName) : []),
        [scheduleRoutes, routeName]
    );

    // Live clock for next departure countdown
    const [now, setNow] = useState<Date>(() => new Date());
    useEffect(() => {
        const timer = setInterval(() => setNow(new Date()), 15000);
        return () => clearInterval(timer);
    }, []);

    const activeSchedule: BusRoute | null = useMemo(() => {
        return resolveActiveScheduleVariant(
            routeSchedules,
            null,
            dayMode,
            isTodayWeekendOrHoliday
        );
    }, [routeSchedules, dayMode, isTodayWeekendOrHoliday]);

    // 3. Resolve Origin Stop & Turnaround Stop
    const originStop: RouteVariationStop | null = useMemo(() => {
        if (!stops.length) return null;
        const first = stops[0];
        return first && first.gpslati > 0 && first.gpslong > 0 ? first : null;
    }, [stops]);

    const turningStop: RouteVariationStop | null = useMemo(() => {
        if (!stops.length) return null;
        return resolveTurnaroundStop(primaryVariant, stops, activeSchedule?.destination);
    }, [primaryVariant, stops, activeSchedule?.destination]);

    // 4. Calculate Upcoming Departures
    const originDepartures = useMemo(() => {
        if (!activeSchedule?.timetable) return {nextDeparture: null, subsequentDepartures: [], allValidDepartures: []};
        return getUpcomingDepartures(activeSchedule.timetable, "ORIGIN", now);
    }, [activeSchedule, now]);

    const destDepartures = useMemo(() => {
        if (!activeSchedule?.timetable) return {nextDeparture: null, subsequentDepartures: [], allValidDepartures: []};
        return getUpcomingDepartures(activeSchedule.timetable, "DEST", now);
    }, [activeSchedule, now]);

    // Handler to open full timetable modal with context of the clicked terminal stop
    const handleOpenPinSchedule = useCallback(
        (targetRole: TerminalRole) => {
            const targetStop = targetRole === "ORIGIN" ? originStop : turningStop;

            closeStopPopups();
            if (map && targetStop && targetStop.gpslati && targetStop.gpslong) {
                map.flyTo({
                    center: [targetStop.gpslong, targetStop.gpslati],
                    zoom: Math.max(map.getZoom(), 15.2),
                    duration: 650,
                });
            }

            const initialLoc: "origin" | "dest" = targetRole === "ORIGIN" ? "origin" : "dest";
            onOpenScheduleModal?.(`route:${routeName}:${initialLoc}`, initialLoc);
        },
        [closeStopPopups, map, originStop, turningStop, onOpenScheduleModal, routeName]
    );

    const isSameLocation = Boolean(
        turningStop &&
        originStop &&
        originStop.nodeid === turningStop.nodeid &&
        Math.abs(originStop.gpslati - turningStop.gpslati) < 0.0001 &&
        Math.abs(originStop.gpslong - turningStop.gpslong) < 0.0001
    );

    const publishedObstacles = useMemo<RegisteredMapPin[]>(() => {
        if (!enabled || !hasDetailedTimetable || !stops.length || !originStop) {
            return [];
        }
        const list: RegisteredMapPin[] = [
            {
                id: "timetable-origin",
                lng: originStop.gpslong,
                lat: originStop.gpslati,
                width: 185,
                height: 48,
            },
        ];
        if (turningStop && !isSameLocation) {
            list.push({
                id: "timetable-dest",
                lng: turningStop.gpslong,
                lat: turningStop.gpslati,
                width: 185,
                height: 48,
            });
        }
        return list;
    }, [enabled, hasDetailedTimetable, stops.length, originStop, turningStop, isSameLocation]);

    usePublishMapPinObstacles("timetable", publishedObstacles);

    // Timetable pins are only supported for cities with detailed schedule
    if (!enabled || !hasDetailedTimetable || !stops.length || !originStop) {
        return null;
    }

    const formattedOriginName = formatTerminalStopName(originStop.nodenm);
    const formattedTurningName = turningStop ? formatTerminalStopName(turningStop.nodenm) : "";

    return (
        <>
            {/* 1. Origin Terminus Timetable Pin (기점 시간표 핀) */}
            <TerminusPin
                role="ORIGIN"
                stop={originStop}
                formattedName={formattedOriginName}
                nextDeparture={originDepartures.nextDeparture}
                onOpen={handleOpenPinSchedule}
            />

            {/* 2. Turnaround Terminus Timetable Pin (회차지 시간표 핀) */}
            {turningStop && !isSameLocation && (
                <TerminusPin
                    role="DEST"
                    stop={turningStop}
                    formattedName={formattedTurningName}
                    nextDeparture={destDepartures.nextDeparture}
                    onOpen={handleOpenPinSchedule}
                />
            )}
        </>
    );
});

export default TimetablePinMarker;
