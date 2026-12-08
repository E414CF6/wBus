import type {BusRoute} from "../types";
import type {DayMode} from "@shared/types/navigation";
import {isWeekend} from "@shared/utils/time";

/**
 * Matches a weekday ("평일") or daily ("매일") timetable variant.
 */
export function findWeekdayVariant(variants: BusRoute[]): BusRoute | undefined {
    return variants.find((r) => r.dayType === "평일" || r.dayType === "매일");
}

/**
 * Matches a holiday/vacation ("휴일", "방학", "토요일", "공휴일") or daily ("매일") timetable variant.
 */
export function findHolidayVariant(variants: BusRoute[]): BusRoute | undefined {
    return variants.find(
        (r) =>
            r.dayType === "방학,휴일" ||
            r.dayType.includes("방학") ||
            r.dayType.includes("휴일") ||
            r.dayType.includes("토요일") ||
            r.dayType.includes("공휴일") ||
            r.dayType === "매일"
    );
}

/**
 * Resolves the active timetable route variant based on DayMode and weekend/holiday status.
 *
 * - When dayMode === "WEEKDAY": Prioritizes "평일" or "매일"
 * - When dayMode === "VACATION": Prioritizes "휴일", "방학", "토요일", "공휴일", or "매일"
 * - When dayMode === "AUTO": Evaluates weekend/holiday status
 */
export function resolveActiveScheduleVariant(
    variants: BusRoute[],
    selectedVariantId?: string | null,
    dayMode: DayMode = "AUTO",
    isTodayWeekendOrHoliday?: boolean
): BusRoute | null {
    if (!variants || variants.length === 0) return null;
    if (selectedVariantId) {
        const found = variants.find((r) => r.id === selectedVariantId);
        if (found) return found;
    }
    const isHol =
        dayMode === "WEEKDAY"
            ? false
            : dayMode === "VACATION"
                ? true
                : (isTodayWeekendOrHoliday ?? isWeekend());
    const matched = isHol ? findHolidayVariant(variants) : findWeekdayVariant(variants);
    return matched ?? variants[0];
}
