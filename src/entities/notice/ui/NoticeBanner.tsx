"use client";

import React, {useEffect, useMemo, useState} from "react";
import {useNoticeList} from "@entities/notice/hooks";
import {UI_TEXT} from "@shared/config/locale";
import {ChevronLeft, ChevronRight, Megaphone} from "lucide-react";

interface NoticeBannerProps {
    onClick: (noticeId?: string) => void;
    className?: string;
    compact?: boolean;
    prioritizeKeyword?: string;
}

function matchesPriorityKeyword(title: string, rawKeyword?: string): boolean {
    const keyword = rawKeyword?.trim();
    if (!keyword || !title) return false;
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // For numeric route identifiers (e.g. "30", "34-1"), avoid matching dates like "2026-04-30" or longer numbers like "130번" / "30-1번"
    if (/^\d+(?:-\d+)?[a-z]?$/i.test(keyword)) {
        const routeNumPattern = new RegExp(`(^|[^0-9])${escaped}(?!-[0-9])번`, "i");
        if (routeNumPattern.test(title)) return true;
        const multiRoutePattern = new RegExp(`(^|[^0-9-])${escaped}(?!-[0-9])\\s*[,·/]\\s*\\d+`, "i");
        if (multiRoutePattern.test(title)) return true;
        return false;
    }
    return title.toLowerCase().includes(keyword.toLowerCase());
}

export const NoticeBanner: React.FC<NoticeBannerProps> = ({
                                                              onClick,
                                                              className = "",
                                                              compact = false,
                                                              prioritizeKeyword,
                                                          }) => {
    const {data: noticeData, loading} = useNoticeList(1);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [isHovered, setIsHovered] = useState(false);
    const [prevKeyword, setPrevKeyword] = useState(prioritizeKeyword);

    if (prevKeyword !== prioritizeKeyword) {
        setPrevKeyword(prioritizeKeyword);
        setCurrentIndex(0);
    }

    // Sort notices by priority keyword match first (when provided), then date desc, then numeric ID desc
    const sortedNotices = useMemo(() => {
        if (!noticeData?.notices?.length) return [];
        return [...noticeData.notices].sort((a, b) => {
            if (prioritizeKeyword) {
                const aMatch = matchesPriorityKeyword(a.title, prioritizeKeyword) ? 0 : 1;
                const bMatch = matchesPriorityKeyword(b.title, prioritizeKeyword) ? 0 : 1;
                if (aMatch !== bMatch) return aMatch - bMatch;
            }
            if (a.date && b.date && a.date !== b.date) {
                return b.date.localeCompare(a.date);
            }
            const idA = parseInt(a.id, 10) || 0;
            const idB = parseInt(b.id, 10) || 0;
            return idB - idA;
        });
    }, [noticeData?.notices, prioritizeKeyword]);

    // Keep top 5 latest notices for cycling carousel
    const latestNotices = useMemo(() => sortedNotices.slice(0, 5), [sortedNotices]);

    const safeIndex = currentIndex < latestNotices.length ? currentIndex : 0;

    // Auto cycle through top latest notices every 5 seconds
    useEffect(() => {
        if (isHovered || latestNotices.length <= 1) return;
        const timer = setInterval(() => {
            setCurrentIndex((prev) => (prev + 1) % latestNotices.length);
        }, 5000);
        return () => clearInterval(timer);
    }, [isHovered, latestNotices.length]);

    const currentNotice = latestNotices[safeIndex] ?? null;

    // Check if notice is recent (within 14 days) or is top 1 latest notice
    const isNew = useMemo(() => {
        if (!currentNotice?.date) return safeIndex === 0;
        const noticeDate = new Date(currentNotice.date);
        if (isNaN(noticeDate.getTime())) return safeIndex === 0;
        const now = new Date();
        const diffDays = Math.ceil(Math.abs(now.getTime() - noticeDate.getTime()) / (1000 * 60 * 60 * 24));
        return diffDays <= 14 || safeIndex === 0;
    }, [currentNotice?.date, safeIndex]);

    const handlePrev = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (latestNotices.length <= 1) return;
        setCurrentIndex((prev) => (prev - 1 + latestNotices.length) % latestNotices.length);
    };

    const handleNext = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (latestNotices.length <= 1) return;
        setCurrentIndex((prev) => (prev + 1) % latestNotices.length);
    };

    const handleDotClick = (e: React.MouseEvent, idx: number) => {
        e.stopPropagation();
        setCurrentIndex(idx);
    };

    if (compact) {
        return (
            <div
                onMouseEnter={() => setIsHovered(true)}
                onMouseLeave={() => setIsHovered(false)}
                onClick={() => onClick(currentNotice?.id)}
                className={`group relative overflow-hidden rounded-xl px-2.5 py-1.5 sm:px-3 min-h-[42px] border border-amber-500/25 dark:border-amber-400/20 bg-gradient-to-r from-amber-500/10 via-orange-500/5 to-amber-600/10 dark:from-amber-500/15 dark:via-orange-500/10 dark:to-amber-500/5 shadow-xs hover:border-amber-500/45 transition-all duration-200 cursor-pointer select-none flex items-center gap-2 ${className}`}
            >
                <div
                    className="flex items-center justify-center w-7 h-7 rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-xs shrink-0"
                >
                    <Megaphone className="w-3.5 h-3.5 stroke-[2.2]"/>
                </div>

                <span
                    className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 whitespace-nowrap shrink-0"
                >
                    {UI_TEXT.NOTICE.PINNED_BADGE}
                </span>

                {loading ? (
                    <div className="h-3.5 flex-1 max-w-52 bg-amber-500/15 rounded animate-pulse"/>
                ) : (
                    <span
                        className="flex-1 min-w-0 truncate text-xs font-bold text-slate-900 dark:text-white group-hover:text-amber-700 dark:group-hover:text-amber-300 transition-colors">
                        {currentNotice ? currentNotice.title : UI_TEXT.NOTICE.LATEST_ITS}
                    </span>
                )}

                <div className="flex items-center gap-1 shrink-0">
                    {latestNotices.length > 1 && (
                        <div className="flex items-center bg-amber-500/10 dark:bg-amber-400/10 rounded-md p-0.5">
                            <button
                                type="button"
                                onClick={handlePrev}
                                aria-label={UI_TEXT.NOTICE.PREV_NOTICE_ARIA}
                                className="p-0.5 rounded hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 transition-colors cursor-pointer"
                            >
                                <ChevronLeft className="w-3.5 h-3.5"/>
                            </button>
                            <button
                                type="button"
                                onClick={handleNext}
                                aria-label={UI_TEXT.NOTICE.NEXT_NOTICE_ARIA}
                                className="p-0.5 rounded hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 transition-colors cursor-pointer"
                            >
                                <ChevronRight className="w-3.5 h-3.5"/>
                            </button>
                        </div>
                    )}
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            onClick();
                        }}
                        className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500 text-amber-800 dark:text-amber-200 hover:text-white text-[10px] font-black border border-amber-500/25 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                        <span>{UI_TEXT.NOTICE.VIEW_ALL}</span>
                        <ChevronRight className="w-3 h-3"/>
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
            onClick={() => onClick(currentNotice?.id)}
            className={`group relative overflow-hidden rounded-2xl p-3 sm:p-3.5 border border-amber-500/20 dark:border-amber-400/20 bg-gradient-to-r from-amber-500/10 via-orange-500/5 to-amber-600/10 dark:from-amber-500/15 dark:via-orange-500/10 dark:to-amber-500/5 backdrop-blur-2xl shadow-xs hover:shadow-md hover:border-amber-500/40 transition-all duration-300 cursor-pointer select-none active:scale-[0.99] ${className}`}
        >
            {/* Background Decorative Glow */}
            <div
                className="absolute -right-10 -bottom-10 w-40 h-40 bg-amber-500/10 dark:bg-amber-400/10 rounded-full blur-3xl group-hover:scale-150 transition-transform duration-500 pointer-events-none"
            />

            <div
                className={`relative flex ${
                    compact
                        ? "flex-col gap-2.5"
                        : "flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3"
                }`}
            >
                {/* Left Side: Icon & Headline */}
                <div className="flex items-start space-x-2.5 min-w-0 flex-1">
                    <div
                        className="relative flex items-center justify-center w-8 h-8 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-md shadow-amber-500/20 shrink-0 group-hover:scale-105 transition-transform duration-200 mt-0.5"
                    >
                        <Megaphone className="w-4 h-4 stroke-[2.2]"/>
                    </div>

                    <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                            <span
                                className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 whitespace-nowrap shrink-0"
                            >
                                {UI_TEXT.NOTICE.WIDGET_TITLE}
                            </span>

                            {isNew && (
                                <span
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-black bg-rose-500 text-white shadow-xs animate-pulse whitespace-nowrap shrink-0"
                                >
                                    <span>{UI_TEXT.NOTICE.BADGE_NEW}</span>
                                </span>
                            )}
                        </div>

                        {loading ? (
                            <div className="h-4 w-40 bg-amber-500/10 rounded-lg animate-pulse my-0.5"/>
                        ) : currentNotice ? (
                            <div className="min-w-0">
                                <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate group-hover:text-amber-600 dark:hover:text-amber-400 transition-colors">
                                    {currentNotice.title}
                                </h3>
                                {currentNotice.date && (
                                    <span
                                        className="text-[11px] text-slate-400 dark:text-slate-500 font-medium block mt-0.5"
                                    >
                                        ({currentNotice.date})
                                    </span>
                                )}
                            </div>
                        ) : (
                            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                                {UI_TEXT.NOTICE.LATEST_ITS}
                            </h3>
                        )}
                    </div>
                </div>

                {/* Right Side: Action Link Button & Carousel Navigation */}
                <div
                    className={`flex items-center justify-between ${
                        compact
                            ? "w-full pt-2 border-t border-amber-500/15"
                            : "sm:justify-end pt-1.5 sm:pt-0 border-t sm:border-t-0 border-amber-500/10"
                    } gap-2 shrink-0`}
                >
                    {/* Carousel Dots & Controls */}
                    {latestNotices.length > 1 ? (
                        <div
                            className="flex items-center space-x-1 bg-amber-500/10 dark:bg-amber-400/10 px-1.5 py-0.5 rounded-lg"
                        >
                            <button
                                type="button"
                                onClick={handlePrev}
                                aria-label={UI_TEXT.NOTICE.PREV_NOTICE_ARIA}
                                className="p-1 rounded hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 transition-colors cursor-pointer"
                            >
                                <ChevronLeft className="w-3 h-3"/>
                            </button>

                            <div className="flex items-center space-x-1 px-1">
                                {latestNotices.map((_, idx) => (
                                    <button
                                        key={idx}
                                        type="button"
                                        onClick={(e) => handleDotClick(e, idx)}
                                        aria-label={UI_TEXT.NOTICE.NOTICE_INDEX_ARIA(idx + 1)}
                                        className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                                            idx === safeIndex
                                                ? "w-3.5 bg-amber-600 dark:bg-amber-400"
                                                : "w-1.5 bg-amber-500/30 hover:bg-amber-500/50"
                                        }`}
                                    />
                                ))}
                            </div>

                            <button
                                type="button"
                                onClick={handleNext}
                                aria-label={UI_TEXT.NOTICE.NEXT_NOTICE_ARIA}
                                className="p-1 rounded hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 transition-colors cursor-pointer"
                            >
                                <ChevronRight className="w-3 h-3"/>
                            </button>
                        </div>
                    ) : (
                        <div/>
                    )}

                    {/* View All Button */}
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            onClick();
                        }}
                        className="flex items-center space-x-1 px-2.5 py-1 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[11px] font-black border border-amber-500/30 transition-all group-hover:bg-amber-500 group-hover:text-white group-hover:shadow-md group-hover:shadow-amber-500/20 cursor-pointer shrink-0"
                    >
                        <span>{UI_TEXT.NOTICE.VIEW_ALL}</span>
                        <ChevronRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5"/>
                    </button>
                </div>
            </div>
        </div>
    );
};
