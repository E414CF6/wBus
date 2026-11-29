"use client";

import React from "react";
import {
    BedDouble,
    Building2,
    BusFront,
    Car,
    ChevronRight,
    Coffee,
    Compass,
    ExternalLink,
    GraduationCap,
    HeartPulse,
    Landmark,
    Loader2,
    MapPin,
    MapPinPlus,
    Mountain,
    ShoppingBag,
    TrainFront,
    Trees,
    X,
} from "lucide-react";
import {getKakaoMapUrl, getKakaoRoadviewUrl, useNearbyStops} from "@entities/station";
import type {NearbyStop} from "@entities/station/types";
import {UI_TEXT} from "@shared/config/locale";
import {BottomSheet} from "@shared/ui";
import {triggerHaptic} from "@shared/utils/haptics";
import type {PoiCategoryKey, SelectedMapPoi} from "../lib/poiLayerUtils";

export interface MapPoiBottomSheetProps {
    poi: SelectedMapPoi | null;
    onClose: () => void;
    onSelectNearbyStop: (stop: NearbyStop) => void;
    onCreateWikiPinAtPoi: (poi: SelectedMapPoi) => void;
}

const CATEGORY_STYLE: Record<PoiCategoryKey, { bg: string; badge: string }> = {
    transit: {
        bg: "bg-blue-600",
        badge: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/20",
    },
    medical: {
        bg: "bg-rose-600",
        badge: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/20",
    },
    education: {
        bg: "bg-indigo-600",
        badge: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/20",
    },
    civic: {
        bg: "bg-slate-700",
        badge: "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/20",
    },
    park: {
        bg: "bg-emerald-600",
        badge: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/20",
    },
    mountain: {
        bg: "bg-teal-700",
        badge: "bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/20",
    },
    food: {
        bg: "bg-amber-600",
        badge: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/20",
    },
    shopping: {
        bg: "bg-violet-600",
        badge: "bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/20",
    },
    finance: {
        bg: "bg-sky-600",
        badge: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/20",
    },
    parking_fuel: {
        bg: "bg-cyan-600",
        badge: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/20",
    },
    lodging: {
        bg: "bg-fuchsia-600",
        badge: "bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-500/20",
    },
    place: {
        bg: "bg-slate-600",
        badge: "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/20",
    },
};

function renderCategoryIcon(categoryKey: PoiCategoryKey, size = 18) {
    switch (categoryKey) {
        case "transit":
            return <TrainFront size={size} strokeWidth={2.3}/>;
        case "medical":
            return <HeartPulse size={size} strokeWidth={2.3}/>;
        case "education":
            return <GraduationCap size={size} strokeWidth={2.3}/>;
        case "civic":
            return <Landmark size={size} strokeWidth={2.3}/>;
        case "park":
            return <Trees size={size} strokeWidth={2.3}/>;
        case "mountain":
            return <Mountain size={size} strokeWidth={2.3}/>;
        case "food":
            return <Coffee size={size} strokeWidth={2.3}/>;
        case "shopping":
            return <ShoppingBag size={size} strokeWidth={2.3}/>;
        case "finance":
            return <Building2 size={size} strokeWidth={2.3}/>;
        case "parking_fuel":
            return <Car size={size} strokeWidth={2.3}/>;
        case "lodging":
            return <BedDouble size={size} strokeWidth={2.3}/>;
        default:
            return <MapPin size={size} strokeWidth={2.3}/>;
    }
}

export const MapPoiBottomSheet: React.FC<MapPoiBottomSheetProps> = ({
                                                                        poi,
                                                                        onClose,
                                                                        onSelectNearbyStop,
                                                                        onCreateWikiPinAtPoi,
                                                                    }) => {
    const isOpen = poi !== null;
    const {nearbyStops, isLoading} = useNearbyStops(
        poi?.lat ?? null,
        poi?.lng ?? null,
        isOpen,
        8,
    );

    if (!poi) return null;

    const S = UI_TEXT.MAP_VIEW.POI_SHEET;
    const style = CATEGORY_STYLE[poi.categoryKey] ?? CATEGORY_STYLE.place;

    const headerContent = (
        <div
            className="relative overflow-hidden bg-transparent px-5 pt-1.5 pb-3.5 text-slate-900 dark:text-white border-b border-black/5 dark:border-white/5 shrink-0">
            <div className="relative z-10 flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-3 min-w-0">
                    <div
                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm ${style.bg}`}>
                        {renderCategoryIcon(poi.categoryKey, 18)}
                    </div>
                    <div className="flex flex-col min-w-0 overflow-hidden">
                        <div className="flex items-center gap-1.5 flex-wrap">
                            <h3 className="truncate text-base sm:text-lg font-extrabold leading-tight tracking-tight text-slate-900 dark:text-white">
                                {poi.name}
                            </h3>
                            <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-black border shrink-0 ${style.badge}`}>
                                {poi.categoryLabel}
                            </span>
                        </div>
                        <div
                            className="flex items-center gap-2 mt-1 text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                            {poi.elevation && (
                                <span className="font-bold text-teal-600 dark:text-teal-400">
                                    {S.ELEVATION_FORMAT(poi.elevation)}
                                </span>
                            )}
                            {poi.englishName && (
                                <span className="truncate">{poi.englishName}</span>
                            )}
                            {!poi.elevation && !poi.englishName && (
                                <span className="font-mono text-[11px]">
                                    {poi.lat.toFixed(5)}, {poi.lng.toFixed(5)}
                                </span>
                            )}
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                    <a
                        href={getKakaoMapUrl(poi.name, poi.lat, poi.lng)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-full bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-slate-200 dark:hover:bg-white/15 transition cursor-pointer active:scale-90"
                        title={S.KAKAO_MAP_TITLE}
                        aria-label={S.KAKAO_MAP_TITLE}
                    >
                        <Compass className="w-3.5 h-3.5"/>
                    </a>
                    <a
                        href={getKakaoRoadviewUrl(poi.lat, poi.lng)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-full bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-200 dark:hover:bg-white/15 transition cursor-pointer active:scale-90"
                        title={S.KAKAO_ROADVIEW_TITLE}
                        aria-label={S.KAKAO_ROADVIEW_TITLE}
                    >
                        <ExternalLink className="w-3.5 h-3.5"/>
                    </a>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 rounded-full bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/15 transition cursor-pointer active:scale-90"
                        title={S.CLOSE_TITLE}
                        aria-label={S.CLOSE_ARIA}
                    >
                        <X className="w-3.5 h-3.5"/>
                    </button>
                </div>
            </div>
        </div>
    );

    return (
        <BottomSheet
            isOpen={isOpen}
            onClose={onClose}
            ariaLabel={S.ARIA_LABEL(poi.name)}
            modalId="poi-detail"
            zIndexClass="z-[120]"
            backdropZIndexClass="z-[115]"
            heightClassName="max-h-[78dvh]"
            handleContent={headerContent}
        >
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar p-4 sm:p-5 space-y-4">
                {/* Nearby Bus Stops Section */}
                <section className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                            <BusFront className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0"/>
                            <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                                {S.NEARBY_STOPS_TITLE}
                            </h4>
                        </div>
                        <span className="text-[11px] font-medium text-slate-400 truncate">
                            {S.NEARBY_STOPS_SUBTITLE}
                        </span>
                    </div>

                    {isLoading ? (
                        <div
                            className="flex items-center justify-center gap-2 py-6 text-xs font-bold text-slate-500 dark:text-slate-400">
                            <Loader2 className="w-4 h-4 animate-spin text-blue-500"/>
                            <span>{S.NEARBY_STOPS_LOADING}</span>
                        </div>
                    ) : nearbyStops.length === 0 ? (
                        <div
                            className="rounded-2xl border border-black/5 dark:border-white/8 bg-slate-50/80 dark:bg-white/[0.03] px-4 py-5 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">
                            {S.NEARBY_STOPS_EMPTY}
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {nearbyStops.map((stop) => (
                                <button
                                    key={stop.nodeid}
                                    type="button"
                                    onClick={() => {
                                        triggerHaptic("selection");
                                        onSelectNearbyStop(stop);
                                    }}
                                    className="group flex items-center justify-between gap-2.5 rounded-2xl border border-black/6 dark:border-white/10 bg-slate-50/90 dark:bg-white/[0.04] hover:bg-blue-50/70 dark:hover:bg-blue-500/10 hover:border-blue-500/30 px-3.5 py-2.5 text-left transition cursor-pointer active:scale-[0.98]"
                                >
                                    <div className="min-w-0">
                                        <p className="text-xs sm:text-[13px] font-extrabold text-slate-900 dark:text-white truncate">
                                            {stop.nodenm}
                                        </p>
                                        <div
                                            className="flex items-center gap-1.5 mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                            {stop.nodeno ? (
                                                <span className="font-mono">{stop.nodeno}</span>
                                            ) : (
                                                <span>{S.STOP_NO_PREFIX}</span>
                                            )}
                                            {typeof stop.distanceMeters === "number" && (
                                                <>
                                                    <span>·</span>
                                                    <span className="text-blue-600 dark:text-blue-400 font-bold">
                                                        {S.STOP_DISTANCE_METERS(stop.distanceMeters)}
                                                    </span>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                    <ChevronRight
                                        className="w-4 h-4 text-slate-400 group-hover:text-blue-500 group-hover:translate-x-0.5 transition shrink-0"/>
                                </button>
                            ))}
                        </div>
                    )}
                </section>

                {/* Wiki Pin Creation CTA */}
                <section className="pt-1">
                    <button
                        type="button"
                        onClick={() => {
                            triggerHaptic("selection");
                            onCreateWikiPinAtPoi(poi);
                        }}
                        className="w-full flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-50/80 dark:bg-emerald-500/10 hover:bg-emerald-100/80 dark:hover:bg-emerald-500/15 px-4 py-3 text-left transition cursor-pointer active:scale-[0.99]"
                    >
                        <div className="flex items-center gap-3 min-w-0">
                            <div
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
                                <MapPinPlus className="w-4 h-4"/>
                            </div>
                            <div className="min-w-0">
                                <p className="text-xs sm:text-sm font-extrabold text-emerald-900 dark:text-emerald-200">
                                    {S.CREATE_WIKI_PIN_BTN}
                                </p>
                                <p className="text-[11px] font-medium text-emerald-700/80 dark:text-emerald-300/75 truncate">
                                    {S.CREATE_WIKI_PIN_DESC}
                                </p>
                            </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"/>
                    </button>
                </section>
            </div>
        </BottomSheet>
    );
};

export default MapPoiBottomSheet;
