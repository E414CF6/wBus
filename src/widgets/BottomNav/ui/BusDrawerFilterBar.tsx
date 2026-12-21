import React from "react";
import {Search, Star, X} from "lucide-react";
import type {RouteColorConfig} from "@entities/route/routeColor";
import type {RouteVariation, RouteVariationStop} from "@entities/route/types";
import {UI_TEXT} from "@shared/config/locale";
import type {DirectionFilter} from "../hooks/useStopSearchFilter";

function stripStopHint(name: string): string {
    return name.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim() || name;
}

function getBaseVariantLabel(label: string): string {
    return label.replace(/\s*\(\d+\)\s*$/, "").trim() || label;
}

interface BusDrawerFilterBarProps {
    effectiveVariations: RouteVariation[];
    currentVariant: RouteVariation | null;
    busesPerVariation: Map<string, number>;
    onSelectVariant: (variantId: string) => void;
    hasDirections: boolean;
    directionFilter: DirectionFilter;
    onDirectionFilterChange: (filter: DirectionFilter) => void;
    favoriteStopsCountInRoute: number;
    stopCount: number;
    stopSearchQuery: string;
    onSearchQueryChange: (q: string) => void;
    turningStop?: RouteVariationStop | null;
    colorTheme?: RouteColorConfig;
}

export const BusDrawerFilterBar: React.FC<BusDrawerFilterBarProps> = ({
                                                                          effectiveVariations,
                                                                          currentVariant,
                                                                          busesPerVariation,
                                                                          onSelectVariant,
                                                                          hasDirections,
                                                                          directionFilter,
                                                                          onDirectionFilterChange,
                                                                          favoriteStopsCountInRoute,
                                                                          stopCount,
                                                                          stopSearchQuery,
                                                                          onSearchQueryChange,
                                                                          turningStop,
                                                                          colorTheme,
                                                                      }) => {
    const metaThemeBadgeBg = colorTheme?.badgeBg ?? "bg-blue-500/15 dark:bg-blue-500/25";
    const metaThemeBg = colorTheme?.bg ?? "bg-blue-600";
    const metaThemeText = colorTheme?.text ?? "text-blue-700 dark:text-blue-300";
    const metaThemeBorder = colorTheme?.border ?? "border-blue-500/30";

    const cleanTurningStopName = turningStop ? stripStopHint(turningStop.nodenm) : null;
    const rawOriginStopName = currentVariant?.stops?.[0]?.nodenm;
    const cleanOriginStopName = rawOriginStopName ? stripStopHint(rawOriginStopName) : null;
    const returnDirectionLabel =
        cleanOriginStopName && cleanOriginStopName !== cleanTurningStopName
            ? UI_TEXT.MAP_VIEW.BUS_DRAWER.DIRECTION_TO_STOP(cleanOriginStopName)
            : cleanTurningStopName
                ? UI_TEXT.MAP_VIEW.BUS_DRAWER.DIRECTION_AFTER_STOP(cleanTurningStopName)
                : UI_TEXT.MAP_VIEW.BUS_DRAWER.DIRECTION_DEST;

    const variantBaseCounts = new Map<string, number>();
    const variantBaseStopCounts = new Map<string, number>();
    for (const v of effectiveVariations) {
        const base = getBaseVariantLabel(v.label);
        const totalStops = v.stopCount || v.stops.length;
        variantBaseCounts.set(base, (variantBaseCounts.get(base) ?? 0) + 1);
        const key = `${base}|${totalStops}`;
        variantBaseStopCounts.set(key, (variantBaseStopCounts.get(key) ?? 0) + 1);
    }

    return (
        <>
            {/* 1. Variation Selector (if route has multiple variations) */}
            {effectiveVariations.length > 1 && (
                <div
                    className="flex items-center gap-1.5 px-4 pb-1.5 text-xs shrink-0 overflow-x-auto no-scrollbar scroll-fade-x pr-5"
                    role="tablist"
                    aria-label={UI_TEXT.MAP_VIEW.BUS_DRAWER.VARIANT_TABLIST_ARIA}
                >
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 shrink-0 mr-0.5">
                        {UI_TEXT.MAP_VIEW.BUS_DRAWER.ROUTE_LABEL}
                    </span>
                    {effectiveVariations.map((variant) => {
                        const isSelectedVariant = variant.routeId === currentVariant?.routeId;
                        const busCountOnVariant = busesPerVariation.get(variant.routeId) ?? 0;
                        const baseLabel = getBaseVariantLabel(variant.label);
                        const stopTotal = variant.stopCount || variant.stops.length;
                        const isDuplicateBase = (variantBaseCounts.get(baseLabel) ?? 0) > 1;
                        const isDuplicateBaseAndCount =
                            (variantBaseStopCounts.get(`${baseLabel}|${stopTotal}`) ?? 0) > 1;
                        const displayLabel =
                            isDuplicateBase && stopTotal > 0 && !isDuplicateBaseAndCount
                                ? `${baseLabel} · ${stopTotal}정류장`
                                : variant.label;

                        return (
                            <button
                                key={variant.routeId}
                                type="button"
                                role="tab"
                                aria-selected={isSelectedVariant}
                                onClick={() => {
                                    onSelectVariant(variant.routeId);
                                    onDirectionFilterChange("all");
                                }}
                                className={`px-2.5 py-1 rounded-full text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 shrink-0 ${
                                    isSelectedVariant
                                        ? `${metaThemeBadgeBg} ${metaThemeText} border ${metaThemeBorder}`
                                        : "bg-slate-100/90 dark:bg-white/[0.06] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-transparent"
                                }`}
                            >
                                <span>{displayLabel}</span>
                                {busCountOnVariant > 0 && (
                                    <span
                                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none ${
                                            isSelectedVariant
                                                ? `${metaThemeBg} text-white`
                                                : "bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300"
                                        }`}
                                    >
                                        {UI_TEXT.MAP_VIEW.BUS_DRAWER.BUS_COUNT_UNIT(busCountOnVariant)}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>
            )}

            {/* 2. Direction Filter & Stop Quick Search Bar */}
            {(hasDirections || favoriteStopsCountInRoute > 0 || stopCount > 5) && (
                <div className="flex flex-col gap-1.5 px-4 pb-2 shrink-0">
                    {(hasDirections || favoriteStopsCountInRoute > 0) && (
                        <div
                            className="flex items-center gap-1.5 text-xs overflow-x-auto no-scrollbar scroll-fade-x pr-3">
                            <button
                                type="button"
                                onClick={() => onDirectionFilterChange("all")}
                                className={`px-2.5 py-1 rounded-full font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                                    directionFilter === "all"
                                        ? `${metaThemeBadgeBg} ${metaThemeText} border ${metaThemeBorder}`
                                        : "bg-slate-100/90 dark:bg-white/[0.06] border border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                                }`}
                            >
                                {UI_TEXT.MAP_VIEW.BUS_DRAWER.DIRECTION_ALL}
                            </button>
                            {hasDirections && (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => onDirectionFilterChange("up")}
                                        className={`px-2.5 py-1 rounded-full font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                                            directionFilter === "up"
                                                ? `${metaThemeBadgeBg} ${metaThemeText} border ${metaThemeBorder}`
                                                : "bg-slate-100/90 dark:bg-white/[0.06] border border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                                        }`}
                                    >
                                        {cleanTurningStopName
                                            ? UI_TEXT.MAP_VIEW.BUS_DRAWER.DIRECTION_TO_STOP(cleanTurningStopName)
                                            : UI_TEXT.MAP_VIEW.BUS_DRAWER.DIRECTION_ORIGIN}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => onDirectionFilterChange("down")}
                                        className={`px-2.5 py-1 rounded-full font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                                            directionFilter === "down"
                                                ? `${metaThemeBadgeBg} ${metaThemeText} border ${metaThemeBorder}`
                                                : "bg-slate-100/90 dark:bg-white/[0.06] border border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                                        }`}
                                    >
                                        {returnDirectionLabel}
                                    </button>
                                </>
                            )}
                            {favoriteStopsCountInRoute > 0 && (
                                <button
                                    type="button"
                                    onClick={() => onDirectionFilterChange("fav")}
                                    className={`px-2.5 py-1 rounded-full font-bold transition cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1 ${
                                        directionFilter === "fav"
                                            ? "bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30"
                                            : "bg-slate-100/90 dark:bg-white/[0.06] border border-transparent text-slate-600 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400"
                                    }`}
                                >
                                    <Star className="w-3 h-3 fill-amber-400 text-amber-500"/>
                                    <span>{UI_TEXT.MAP_VIEW.BUS_DRAWER.FAVORITES_COUNT(favoriteStopsCountInRoute)}</span>
                                </button>
                            )}
                        </div>
                    )}

                    {stopCount > 5 && (
                        <div className="relative flex items-center">
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none"/>
                            <input
                                id="bus-drawer-stop-search"
                                name="bus-drawer-stop-search"
                                type="text"
                                value={stopSearchQuery}
                                onChange={(e) => onSearchQueryChange(e.target.value)}
                                placeholder={UI_TEXT.MAP_VIEW.BUS_DRAWER.STOP_SEARCH_PLACEHOLDER}
                                aria-label={UI_TEXT.MAP_VIEW.BUS_DRAWER.STOP_SEARCH_ARIA}
                                className="w-full pl-8.5 pr-8 py-1.5 leading-snug rounded-xl bg-slate-100/85 dark:bg-white/[0.06] border border-transparent focus:border-blue-500/40 focus:bg-white dark:focus:bg-white/10 text-xs font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition"
                            />
                            {stopSearchQuery && (
                                <button
                                    type="button"
                                    onClick={() => onSearchQueryChange("")}
                                    className="absolute right-2 p-0.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                                    aria-label={UI_TEXT.COMMON.CLEAR_SEARCH_ARIA}
                                >
                                    <X className="w-3.5 h-3.5"/>
                                </button>
                            )}
                        </div>
                    )}
                </div>
            )}
        </>
    );
};
