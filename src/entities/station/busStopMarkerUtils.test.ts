import {describe, expect, it} from "vitest";
import {
    findPairedOppositeStop,
    normalizeStopName,
} from "./busStopMarkerUtils";
import type {BusStop} from "@entities/station/types";

describe("busStopMarkerUtils", () => {
    describe("normalizeStopName", () => {
        it("strips parenthesis and terminal suffixes correctly", () => {
            expect(normalizeStopName("원주의료원(시내방면)")).toBe("원주의료원");
            expect(normalizeStopName("연세대 미래캠퍼스 승강장")).toBe("연세대 미래캠퍼스");
            expect(normalizeStopName("관설동 종점")).toBe("관설동");
            expect(normalizeStopName("장양리 회차지")).toBe("장양리");
            expect(normalizeStopName("원주역")).toBe("원주역");
        });
    });

    describe("findPairedOppositeStop", () => {
        it("matches opposite stop with identical name across the road", () => {
            const stopA: BusStop = {
                nodeid: "STOP_A",
                nodenm: "원주의료원",
                nodeno: "41258",
                gpslati: 37.3400,
                gpslong: 127.9200,
                updowncd: 0,
            };
            const stopB: BusStop = {
                nodeid: "STOP_B",
                nodenm: "원주의료원",
                nodeno: "41259",
                gpslati: 37.3402,
                gpslong: 127.9203, // ~35m away
                updowncd: 1,
            };
            const stopC: BusStop = {
                nodeid: "STOP_C",
                nodenm: "원주역",
                nodeno: "41200",
                gpslati: 37.3600,
                gpslong: 127.9400,
                updowncd: 0,
            };

            const matched = findPairedOppositeStop(stopA, [stopA, stopB, stopC]);
            expect(matched).not.toBeNull();
            expect(matched?.nodeid).toBe("STOP_B");
        });

        it("matches opposite stop with opposing updowncd if within range", () => {
            const stopA: BusStop = {
                nodeid: "STOP_1",
                nodenm: "시청앞",
                nodeno: "101",
                gpslati: 37.3400,
                gpslong: 127.9200,
                updowncd: 0,
            };
            const stopB: BusStop = {
                nodeid: "STOP_2",
                nodenm: "시청앞(건너편)",
                nodeno: "102",
                gpslati: 37.3401,
                gpslong: 127.9202,
                updowncd: 1,
            };

            const matched = findPairedOppositeStop(stopA, [stopA, stopB]);
            expect(matched?.nodeid).toBe("STOP_2");
        });

        it("returns null when no stop is within distance threshold", () => {
            const stopA: BusStop = {
                nodeid: "STOP_1",
                nodenm: "정류장A",
                nodeno: "1",
                gpslati: 37.34,
                gpslong: 127.92,
            };
            const stopFar: BusStop = {
                nodeid: "STOP_2",
                nodenm: "정류장A",
                nodeno: "2",
                gpslati: 37.40,
                gpslong: 127.99,
            };

            expect(findPairedOppositeStop(stopA, [stopA, stopFar])).toBeNull();
        });
    });
});
