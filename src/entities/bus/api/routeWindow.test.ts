import {describe, expect, it, vi} from "vitest";
import {distributedCache} from "@shared/cache/distributedCache";
import {formatMinutesToTime, getCurrentKstMinutes, parseTimeToMinutes,} from "@shared/utils/time";
import {
    extractRouteNumber,
    getRouteOperatingWindow,
    invalidateRouteWindowScheduleCache,
    isRouteInServiceWindow,
    recordRouteBusActivity,
    registerCityRoutesMapping,
    registerRouteIdMapping,
    resolveRouteNumber,
} from "./routeWindow";

describe("routeWindow utility functions", () => {
    describe("parseTimeToMinutes", () => {
        it("correctly parses valid HH:MM strings into minutes", () => {
            expect(parseTimeToMinutes("00:00")).toBe(0);
            expect(parseTimeToMinutes("06:30")).toBe(390);
            expect(parseTimeToMinutes("12:00")).toBe(720);
            expect(parseTimeToMinutes("23:59")).toBe(1439);
        });

        it("handles whitespace and single-digit hours", () => {
            expect(parseTimeToMinutes(" 6:30 ")).toBe(390);
            expect(parseTimeToMinutes(" 0:00 ")).toBe(0);
        });

        it("returns null for invalid, empty, or special marker values", () => {
            expect(parseTimeToMinutes(null)).toBeNull();
            expect(parseTimeToMinutes(undefined)).toBeNull();
            expect(parseTimeToMinutes("")).toBeNull();
            expect(parseTimeToMinutes("-")).toBeNull();
            expect(parseTimeToMinutes("통학")).toBeNull();
            expect(parseTimeToMinutes("invalid")).toBeNull();
            expect(parseTimeToMinutes("abc:def")).toBeNull();
        });
    });

    describe("formatMinutesToTime", () => {
        it("formats minutes into padded HH:MM format", () => {
            expect(formatMinutesToTime(0)).toBe("00:00");
            expect(formatMinutesToTime(390)).toBe("06:30");
            expect(formatMinutesToTime(720)).toBe("12:00");
            expect(formatMinutesToTime(1439)).toBe("23:59");
        });

        it("wraps around values beyond 1440 minutes", () => {
            expect(formatMinutesToTime(1440)).toBe("00:00");
            expect(formatMinutesToTime(1470)).toBe("00:30");
        });
    });

    describe("extractRouteNumber", () => {
        it("cleans route variants with dayType annotations", () => {
            expect(extractRouteNumber("30(평일)")).toBe("30");
            expect(extractRouteNumber("34(방학)")).toBe("34");
            expect(extractRouteNumber("34-1(토,공휴일)")).toBe("34-1");
        });

        it("extracts short route number from Wonju city route IDs (GWB32020...)", () => {
            expect(extractRouteNumber("GWB320200030")).toBe("30");
            expect(extractRouteNumber("GWB320200034")).toBe("34");
            expect(extractRouteNumber("GWB320200341")).toBe("341");
        });

        it("preserves non-GWB route IDs without modification", () => {
            expect(extractRouteNumber("WJB251000068")).toBe("WJB251000068");
            expect(extractRouteNumber("WJB251000331")).toBe("WJB251000331");
        });

        it("returns plain numbers intact", () => {
            expect(extractRouteNumber("30")).toBe("30");
            expect(extractRouteNumber("34-1")).toBe("34-1");
            expect(extractRouteNumber("2-1")).toBe("2-1");
        });
    });

    describe("getCurrentKstMinutes", () => {
        it("returns a valid minute number within 0 ~ 1439", () => {
            const minutes = getCurrentKstMinutes();
            expect(minutes).toBeGreaterThanOrEqual(0);
            expect(minutes).toBeLessThan(1440);
        });

        it("correctly converts UTC dates to KST (UTC+9)", () => {
            // 2026-09-12T00:00:00Z -> 09:00 in KST -> 540 minutes
            const testUtcDate = new Date(Date.UTC(2026, 8, 12, 0, 0, 0));
            const kstMinutes = getCurrentKstMinutes(testUtcDate);
            expect(kstMinutes).toBe(540);
        });
    });

    describe("cityCode window and activity isolation", () => {
        it("resolves Wonju route 30 from schedule_json while non-Wonju route 30 uses default window", () => {
            const wonjuWindow = getRouteOperatingWindow("30", "32020");
            const chuncheonWindow = getRouteOperatingWindow("30", "32010");

            expect(wonjuWindow.source).toBe("schedule_json");
            expect(chuncheonWindow.source).toBe("default");
        });

        it("isolates dynamic activity overrides by cityCode during late-night hours", () => {
            // 03:00 KST = 18:00 UTC previous day (outside normal operating window)
            const dawnDate = new Date(Date.UTC(2026, 8, 11, 18, 0, 0));

            recordRouteBusActivity("NIGHT_TEST_ROUTE", 2, "32020");

            const wonjuStatus = isRouteInServiceWindow("NIGHT_TEST_ROUTE", dawnDate, "32020");
            const otherCityStatus = isRouteInServiceWindow("NIGHT_TEST_ROUTE", dawnDate, "32010");

            expect(wonjuStatus.inService).toBe(true);
            expect(wonjuStatus.reason).toBe("activity_override");
            expect(otherCityStatus.inService).toBe(false);
            expect(otherCityStatus.reason).toBe("outside_window");
        });
    });

    describe("routeId to routeNo mapping and cache invalidation", () => {
        it("resolves WJB serial routeIds to registered route numbers for timetable windows", () => {
            registerRouteIdMapping("32020", "WJB251000999", "30");
            expect(resolveRouteNumber("WJB251000999", "32020")).toBe("30");

            const win = getRouteOperatingWindow("WJB251000999", "32020");
            expect(win.routeNo).toBe("30");
            expect(win.source).toBe("schedule_json");
        });

        it("uses routeNoHint when provided and invalidates windows cleanly", () => {
            invalidateRouteWindowScheduleCache();
            const win = getRouteOperatingWindow("WJB251000888", "32020", {routeNoHint: "34"});
            expect(win.routeNo).toBe("34");
            expect(win.source).toBe("schedule_json");
        });

        it("skips redundant Redis route-id-map writes when city mappings have not changed", () => {
            const setSpy = vi.spyOn(distributedCache, "set").mockResolvedValue(true);
            const sampleRoutes = [
                {routeid: "DEDUPE_ID_1", routeno: "30"},
                {routeid: "DEDUPE_ID_2", routeno: "34"},
            ];

            registerCityRoutesMapping("32099", sampleRoutes);
            registerCityRoutesMapping("32099", sampleRoutes);
            registerCityRoutesMapping("32099", sampleRoutes);

            expect(setSpy).toHaveBeenCalledTimes(1);
            setSpy.mockRestore();
        });
    });
});
