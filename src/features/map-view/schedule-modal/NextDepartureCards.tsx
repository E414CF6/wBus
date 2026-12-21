"use client";

import React from "react";
import {Clock, RotateCw} from "lucide-react";
import type {getNextDeparture} from "@entities/schedule";
import {UI_TEXT} from "@shared/config/locale";

type NextDepartureInfo = ReturnType<typeof getNextDeparture>;

interface NextDepartureCardsProps {
    nextDepInfo: NextDepartureInfo;
    dayType: string;
    originName: string;
    destName: string;
    hourlyLocation: "origin" | "dest";
    onSelectLocation: (loc: "origin" | "dest") => void;
}

export const NextDepartureCards: React.FC<NextDepartureCardsProps> = ({
                                                                          nextDepInfo,
                                                                          dayType,
                                                                          originName,
                                                                          destName,
                                                                          hourlyLocation,
                                                                          onSelectLocation,
                                                                      }) => {
    const isOriginSelected = hourlyLocation === "origin";
    const isDestSelected = hourlyLocation === "dest";

    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
                type="button"
                aria-pressed={isOriginSelected}
                onClick={() => onSelectLocation("origin")}
                className={`w-full text-left px-2.5 py-2 sm:px-3 sm:py-2.5 rounded-2xl bg-blue-50/85 dark:bg-blue-950/35 border transition-all duration-200 cursor-pointer flex items-center justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    isOriginSelected
                        ? "border-blue-500 dark:border-blue-400 ring-2 ring-blue-500/45 shadow-sm"
                        : "border-blue-200/80 dark:border-blue-900/60 opacity-85 hover:opacity-100 hover:border-blue-400/70"
                }`}
                title={UI_TEXT.TIMETABLE.ORIGIN_CARD_TITLE(originName)}
            >
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-blue-700 dark:text-blue-300">
                        <Clock className="w-3 h-3 shrink-0"/>
                        <span className="truncate">{UI_TEXT.TIMETABLE.ORIGIN_DEP_BTN(originName)}</span>
                    </div>
                    <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap leading-tight">
                        {nextDepInfo.nextOrigin ? (
                            <>
                                <span
                                    className="font-mono text-lg sm:text-[19px] font-black text-blue-900 dark:text-blue-100">
                                    {nextDepInfo.nextOrigin.originDepTime}
                                </span>
                                <span
                                    className="text-[11px] font-extrabold text-blue-600 dark:text-blue-400 whitespace-nowrap">
                                    (
                                    {nextDepInfo.originWaitMins !== null &&
                                        (nextDepInfo.originWaitMins <= 0
                                            ? UI_TEXT.BUS_ITEM.DEPARTING_SOON
                                            : UI_TEXT.TIME.WAIT_MINUTES_AFTER(nextDepInfo.originWaitMins))}
                                    )
                                </span>
                            </>
                        ) : (
                            <span className="text-xs font-bold text-slate-400">{UI_TEXT.TIMETABLE.SERVICE_ENDED}</span>
                        )}
                    </div>
                    {nextDepInfo.nextOrigin?.notes && (
                        <div className="text-[10px] font-bold text-blue-600 dark:text-blue-400 mt-0.5 line-clamp-1">
                            ※ {nextDepInfo.nextOrigin.notes}
                        </div>
                    )}
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0 self-start">
                    <span
                        className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-black whitespace-nowrap ${
                            isOriginSelected
                                ? "bg-blue-600 text-white"
                                : "bg-blue-500/10 text-blue-700 dark:text-blue-300"
                        }`}
                    >
                        {isOriginSelected ? "선택됨" : "클릭하여 전환"}
                    </span>
                    <span
                        className="px-1.5 py-0.5 rounded-md bg-blue-500/10 text-[9.5px] font-black text-blue-700 dark:text-blue-300">
                        {dayType}
                    </span>
                </div>
            </button>

            <button
                type="button"
                aria-pressed={isDestSelected}
                onClick={() => onSelectLocation("dest")}
                className={`w-full text-left px-2.5 py-2 sm:px-3 sm:py-2.5 rounded-2xl bg-amber-50/85 dark:bg-amber-950/35 border transition-all duration-200 cursor-pointer flex items-center justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                    isDestSelected
                        ? "border-amber-500 dark:border-amber-400 ring-2 ring-amber-500/45 shadow-sm"
                        : "border-amber-200/80 dark:border-amber-900/60 opacity-85 hover:opacity-100 hover:border-amber-400/70"
                }`}
                title={UI_TEXT.TIMETABLE.DEST_CARD_TITLE(destName)}
            >
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                        <RotateCw className="w-3 h-3 shrink-0"/>
                        <span className="truncate">{UI_TEXT.TIMETABLE.TURNAROUND_DEP_BTN(destName)}</span>
                    </div>
                    <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap leading-tight">
                        {nextDepInfo.nextDest ? (
                            <>
                                <span
                                    className="font-mono text-lg sm:text-[19px] font-black text-amber-900 dark:text-amber-100">
                                    {nextDepInfo.nextDest.destDepTime}
                                </span>
                                <span
                                    className="text-[11px] font-extrabold text-amber-600 dark:text-amber-400 whitespace-nowrap">
                                    (
                                    {nextDepInfo.destWaitMins !== null &&
                                        (nextDepInfo.destWaitMins <= 0
                                            ? UI_TEXT.BUS_ITEM.DEPARTING_SOON
                                            : UI_TEXT.TIME.WAIT_MINUTES_AFTER(nextDepInfo.destWaitMins))}
                                    )
                                </span>
                            </>
                        ) : (
                            <span className="text-xs font-bold text-slate-400">{UI_TEXT.TIMETABLE.SERVICE_ENDED}</span>
                        )}
                    </div>
                    {nextDepInfo.nextDest?.notes && (
                        <div className="text-[10px] font-bold text-amber-600 dark:text-amber-400 mt-0.5 line-clamp-1">
                            ※ {nextDepInfo.nextDest.notes}
                        </div>
                    )}
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0 self-start">
                    <span
                        className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-black whitespace-nowrap ${
                            isDestSelected
                                ? "bg-amber-600 text-white"
                                : "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                        }`}
                    >
                        {isDestSelected ? "선택됨" : "클릭하여 전환"}
                    </span>
                    <span
                        className="px-1.5 py-0.5 rounded-md bg-amber-500/10 text-[9.5px] font-black text-amber-700 dark:text-amber-300">
                        {dayType}
                    </span>
                </div>
            </button>
        </div>
    );
};
