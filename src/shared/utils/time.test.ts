import {describe, expect, it} from "vitest";
import {
    formatMinutesToTime,
    getCurrentKstMinutes,
    isSaturday,
    isWeekend,
    parseTimeToMinutes,
} from "./time";

describe("timeUtils", () => {
    describe("parseTimeToMinutes", () => {
        it("correctly parses valid HH:mm time strings", () => {
            expect(parseTimeToMinutes("00:00")).toBe(0);
            expect(parseTimeToMinutes("06:30")).toBe(390);
            expect(parseTimeToMinutes("14:45")).toBe(885);
            expect(parseTimeToMinutes("23:59")).toBe(1439);
        });

        it("returns null for invalid inputs or empty strings", () => {
            expect(parseTimeToMinutes(null)).toBeNull();
            expect(parseTimeToMinutes(undefined)).toBeNull();
            expect(parseTimeToMinutes("")).toBeNull();
            expect(parseTimeToMinutes("-")).toBeNull();
            expect(parseTimeToMinutes("invalid")).toBeNull();
            expect(parseTimeToMinutes("25:00")).toBe(1500);
        });
    });

    describe("formatMinutesToTime", () => {
        it("formats total minutes into HH:mm with zero-padding", () => {
            expect(formatMinutesToTime(0)).toBe("00:00");
            expect(formatMinutesToTime(65)).toBe("01:05");
            expect(formatMinutesToTime(885)).toBe("14:45");
        });
    });

    describe("isWeekend", () => {
        it("identifies Saturday and Sunday accurately", () => {
            const saturday = new Date("2026-09-05T12:00:00"); // Saturday
            const sunday = new Date("2026-09-06T12:00:00"); // Sunday
            const monday = new Date("2026-09-07T12:00:00"); // Monday

            expect(isWeekend(saturday)).toBe(true);
            expect(isWeekend(sunday)).toBe(true);
            expect(isWeekend(monday)).toBe(false);
        });
    });

    describe("isSaturday", () => {
        it("identifies Saturday accurately and returns false for other days", () => {
            const saturday = new Date("2026-09-05T12:00:00"); // Saturday
            const sunday = new Date("2026-09-06T12:00:00"); // Sunday
            const monday = new Date("2026-09-07T12:00:00"); // Monday

            expect(isSaturday(saturday)).toBe(true);
            expect(isSaturday(sunday)).toBe(false);
            expect(isSaturday(monday)).toBe(false);
        });
    });

    describe("getCurrentKstMinutes", () => {
        it("returns a valid minute number within 0 ~ 1439", () => {
            const minutes = getCurrentKstMinutes();
            expect(minutes).toBeGreaterThanOrEqual(0);
            expect(minutes).toBeLessThan(1440);
        });

        it("accurately converts UTC dates to KST (UTC+9)", () => {
            // 2026-09-12T00:00:00Z -> 09:00 KST -> 540 minutes
            const utcDate = new Date(Date.UTC(2026, 8, 12, 0, 0, 0));
            expect(getCurrentKstMinutes(utcDate)).toBe(540);

            // 2026-09-12T15:30:00Z -> 00:30 next day KST -> 30 minutes
            const midnightRollover = new Date(Date.UTC(2026, 8, 12, 15, 30, 0));
            expect(getCurrentKstMinutes(midnightRollover)).toBe(30);
        });
    });
});
