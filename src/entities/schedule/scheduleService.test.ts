import {afterEach, describe, expect, it, vi} from "vitest";
import {distributedCache} from "@shared/cache/distributedCache";
import {
    buildScheduleWindowsSummary,
    getCacheMetadata,
    MIN_REFRESH_INTERVAL_DAYS,
    MIN_REFRESH_INTERVAL_MS,
    projectScheduleDataset,
    reconcileScrapedDataset,
    refreshSchedule,
} from "./scheduleService";
import type {RouteDataset} from "./types";

describe("scheduleService caching and refresh interval", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });
    it("has MIN_REFRESH_INTERVAL_DAYS set to 3", () => {
        expect(MIN_REFRESH_INTERVAL_DAYS).toBe(3);
        expect(MIN_REFRESH_INTERVAL_MS).toBe(3 * 24 * 60 * 60 * 1000);
    });

    it("returns correct metadata with 3-day refresh interval", () => {
        const dummyData: RouteDataset = {
            updatedAt: new Date().toISOString(),
            sourceUrl: "http://its.wonju.go.kr/bus/bus04.do",
            totalRoutes: 5,
            routes: [],
        };

        const meta = getCacheMetadata(dummyData);
        expect(meta.minRefreshIntervalDays).toBe(3);
        expect(meta.canRefresh).toBe(false);

        const updatedMs = new Date(dummyData.updatedAt).getTime();
        const nextMs = new Date(meta.nextRefreshAvailableAt!).getTime();
        expect(nextMs - updatedMs).toBe(3 * 24 * 60 * 60 * 1000);
    });

    it("allows refresh when updatedAt is older than 3 days", () => {
        const fourDaysAgo = new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString();
        const dummyData: RouteDataset = {
            updatedAt: fourDaysAgo,
            sourceUrl: "http://its.wonju.go.kr/bus/bus04.do",
            totalRoutes: 5,
            routes: [],
        };

        const meta = getCacheMetadata(dummyData);
        expect(meta.canRefresh).toBe(true);
    });

    it("disallows refresh when updatedAt is within 3 days (e.g. 2 days ago)", () => {
        const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
        const dummyData: RouteDataset = {
            updatedAt: twoDaysAgo,
            sourceUrl: "http://its.wonju.go.kr/bus/bus04.do",
            totalRoutes: 5,
            routes: [],
        };

        const meta = getCacheMetadata(dummyData);
        expect(meta.canRefresh).toBe(false);
    });

    it("rejects empty scrapes or severe route count drops in reconcileScrapedDataset", () => {
        const prev: RouteDataset = {
            updatedAt: "2026-01-01T00:00:00.000Z",
            sourceUrl: "http://its.wonju.go.kr",
            totalRoutes: 4,
            routes: ["1", "2", "30", "34"].map((no) => ({
                id: no,
                rawNo: no,
                routeNo: no,
                dayType: "매일",
                origin: "A",
                destination: "B",
                firstBus: "06:00",
                lastBus: "22:00",
                runCount: "10",
                interval: "30",
                timetable: [{seq: 1, originDepTime: "06:00", destDepTime: "06:40", type: "일반", notes: ""}],
            })),
        };

        const empty = reconcileScrapedDataset({
            updatedAt: "2026-01-02T00:00:00.000Z",
            sourceUrl: "http://its.wonju.go.kr",
            totalRoutes: 0,
            routes: [],
        }, prev);
        expect(empty.accepted).toBe(false);
        expect(empty.reason).toBe("empty-dataset");

        const truncated = reconcileScrapedDataset({
            updatedAt: "2026-01-02T00:00:00.000Z",
            sourceUrl: "http://its.wonju.go.kr",
            totalRoutes: 1,
            routes: [prev.routes[0]],
        }, prev);
        expect(truncated.accepted).toBe(false);
        expect(truncated.reason).toContain("route-count-drop");
    });

    it("preserves prior timetable when individual detail scrape fails", () => {
        const prev: RouteDataset = {
            updatedAt: "2026-01-01T00:00:00.000Z",
            sourceUrl: "http://its.wonju.go.kr",
            totalRoutes: 2,
            routes: [
                {
                    id: "1",
                    rawNo: "30",
                    routeNo: "30",
                    dayType: "매일",
                    origin: "장양리",
                    destination: "연세대",
                    firstBus: "06:00",
                    lastBus: "22:00",
                    runCount: "20",
                    interval: "20",
                    timetable: [{seq: 1, originDepTime: "06:00", destDepTime: "06:40", type: "일반", notes: ""}],
                },
                {
                    id: "2",
                    rawNo: "34",
                    routeNo: "34",
                    dayType: "매일",
                    origin: "관설동",
                    destination: "연세대",
                    firstBus: "06:10",
                    lastBus: "22:10",
                    runCount: "10",
                    interval: "30",
                    timetable: [{seq: 1, originDepTime: "06:10", destDepTime: "06:50", type: "일반", notes: ""}],
                },
            ],
        };

        const scraped = {
            updatedAt: "2026-01-02T00:00:00.000Z",
            sourceUrl: "http://its.wonju.go.kr",
            totalRoutes: 2,
            failedRouteNos: ["34"],
            successCount: 1,
            routes: [
                {
                    ...prev.routes[0],
                    timetable: [{seq: 1, originDepTime: "05:55", destDepTime: "06:35", type: "저상", notes: "신규"}],
                },
                {
                    ...prev.routes[1],
                    timetable: [],
                },
            ],
        };

        const res = reconcileScrapedDataset(scraped, prev);
        expect(res.accepted).toBe(true);
        expect(res.preservedRoutes).toBe(1);
        expect(res.dataset?.routes[0].timetable[0].originDepTime).toBe("05:55");
        expect(res.dataset?.routes[1].timetable).toHaveLength(1);
        expect(res.dataset?.routes[1].timetable[0].originDepTime).toBe("06:10");
    });

    it("skips scraping when distributed Redis lock is held by another worker", async () => {
        vi.spyOn(distributedCache, "getStatus").mockReturnValue({configured: true, backend: "upstash"});
        const lockSpy = vi.spyOn(distributedCache, "acquireLock").mockResolvedValueOnce(null);
        const fetchSpy = vi.spyOn(globalThis, "fetch");

        const res = await refreshSchedule(true, true);
        expect(res.refreshed).toBe(false);
        expect(lockSpy).toHaveBeenCalledWith("lock:schedule:refresh", 75);
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it("projects summary and routeNo subsets without mutating the source dataset", () => {
        const dataset: RouteDataset = {
            updatedAt: "2026-01-01T00:00:00.000Z",
            sourceUrl: "http://its.wonju.go.kr",
            totalRoutes: 2,
            routes: [
                {
                    id: "1",
                    rawNo: "30",
                    routeNo: "30",
                    dayType: "매일",
                    origin: "장양리",
                    destination: "연세대",
                    firstBus: "06:00",
                    lastBus: "22:00",
                    runCount: "20",
                    interval: "20",
                    timetable: [{seq: 1, originDepTime: "06:00", destDepTime: "06:40", type: "일반", notes: ""}],
                },
                {
                    id: "2",
                    rawNo: "34",
                    routeNo: "34",
                    dayType: "매일",
                    origin: "관설동",
                    destination: "연세대",
                    firstBus: "06:10",
                    lastBus: "22:10",
                    runCount: "10",
                    interval: "30",
                    timetable: [{seq: 1, originDepTime: "06:10", destDepTime: "06:50", type: "일반", notes: ""}],
                },
            ],
        };

        const summary = projectScheduleDataset(dataset, {view: "summary"});
        expect(summary.routes).toHaveLength(2);
        expect(summary.routes[0].timetable).toEqual([]);
        expect(dataset.routes[0].timetable).toHaveLength(1);

        const routeOnly = projectScheduleDataset(dataset, {routeNo: "30"});
        expect(routeOnly.routes).toHaveLength(1);
        expect(routeOnly.routes[0].routeNo).toBe("30");
        expect(routeOnly.routes[0].timetable).toHaveLength(1);

        const windows = buildScheduleWindowsSummary(dataset);
        expect(windows.routes).toEqual([
            {routeNo: "30", firstBus: "06:00", lastBus: "22:00", dayType: "매일"},
            {routeNo: "34", firstBus: "06:10", lastBus: "22:10", dayType: "매일"},
        ]);
    });
});

