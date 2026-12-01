"use client";

import {UI_TEXT} from "@shared/config/locale";
import {Modal} from "@shared/ui";

import React, {useState} from "react";

import type {YonseiRouteDetailModalProps} from "./types";

import {useYonseiRouteDetail} from "./hooks/useYonseiRouteDetail";
import {RouteDetailFootnoteStrip} from "./ui/YonseiRouteDetail/RouteDetailFootnoteStrip";
import {RouteDetailHeader} from "./ui/YonseiRouteDetail/RouteDetailHeader";
import {RouteDetailSearch} from "./ui/YonseiRouteDetail/RouteDetailSearch";
import {RouteDetailTable} from "./ui/YonseiRouteDetail/RouteDetailTable";

export const YonseiRouteDetailModal: React.FC<YonseiRouteDetailModalProps> = ({
                                                                                  route,
                                                                                  allYonseiRoutes,
                                                                                  onClose,
                                                                                  isBookmarked: _isBookmarked,
                                                                                  onToggleBookmark: _onToggleBookmark,
                                                                                  onSelectMapRoute,
                                                                                  currentTime,
                                                                              }) => {
    const [tableSearch, setTableSearch] = useState("");
    const [selectedFootnote, setSelectedFootnote] = useState<number | null>(null);
    const [prevRouteId, setPrevRouteId] = useState<string | null>(route?.id ?? null);
    if ((route?.id ?? null) !== prevRouteId) {
        setPrevRouteId(route?.id ?? null);
        if (route) {
            setTableSearch("");
            setSelectedFootnote(null);
        }
    }

    const now = currentTime || new Date();

    const {
        currentHourStr,
        footnoteMap,
        dualHourlyTimetable,
        isSingleSchedule,
        footnoteCounts,
    } = useYonseiRouteDetail({
        route,
        allYonseiRoutes,
        tableSearch,
        now,
        selectedFootnote,
    });

    const isOpen = Boolean(route);
    const targetRouteNo = route?.routeNo ?? "";
    const isHoechon = targetRouteNo === "34-1";
    const locationLabel = isHoechon
        ? UI_TEXT.YONSEI.LOCATION_HOECHON
        : UI_TEXT.YONSEI.LOCATION_YONSEI;

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            maxWidth="3xl"
            height="tall"
            hideCloseButton
            className="bg-white dark:bg-[#121620]"
            bodyClassName="overflow-hidden"
            modalId={route ? `yonsei-detail-${route.routeNo}` : "yonsei-detail"}
            ariaLabel={route ? UI_TEXT.TIMETABLE.MODAL_ARIA(route.routeNo) : UI_TEXT.SCHEDULE.TIMETABLE}
        >
            {route && (
                <>
                    {/* Header */}
                    <RouteDetailHeader
                        targetRouteNo={targetRouteNo}
                        locationLabel={locationLabel}
                        isSingleSchedule={isSingleSchedule}
                        onClose={onClose}
                        onSelectMapRoute={onSelectMapRoute}
                        currentHourStr={currentHourStr}
                        totalHoursCount={dualHourlyTimetable.length}
                    />

                    {/* Search Bar */}
                    <RouteDetailSearch
                        tableSearch={tableSearch}
                        onSearchChange={setTableSearch}
                    />

                    {/* Timetable Table */}
                    <RouteDetailTable
                        dualHourlyTimetable={dualHourlyTimetable}
                        isSingleSchedule={isSingleSchedule}
                        selectedFootnote={selectedFootnote}
                        onSelectFootnote={setSelectedFootnote}
                    />

                    {/* Footnote Strip Box */}
                    <RouteDetailFootnoteStrip
                        footnoteMap={footnoteMap}
                        selectedFootnote={selectedFootnote}
                        onSelectFootnote={setSelectedFootnote}
                        footnoteCounts={footnoteCounts}
                    />
                </>
            )}
        </Modal>
    );
};
