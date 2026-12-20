import {beforeEach, describe, expect, it, vi} from "vitest";
import {NextRequest} from "next/server";
import {GET} from "./route";

const mockGetCachedCityRoutes = vi.fn();
const mockFetchBusLocations = vi.fn();
const mockGetClientPollHint = vi.fn(
    (_routeIds?: unknown, _cityCode?: unknown): { inService: boolean; nextPollAfterMs?: number } => ({
        inService: true,
    })
);

vi.mock("@entities/bus/server", () => ({
    fetchBusLocations: (...args: unknown[]) => mockFetchBusLocations(...args),
    getAdaptiveTtlSeconds: () => 8,
    getCachedCityRoutes: (...args: unknown[]) => mockGetCachedCityRoutes(...args),
    getClientPollHint: (routeIds?: unknown, cityCode?: unknown) => mockGetClientPollHint(routeIds, cityCode),
    warmRouteWindowResources: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@shared/cache/server", () => ({
    getCachedOrFetch: async (_key: string, fetcher: () => Promise<unknown>) => ({
        data: await fetcher(),
        timestamp: Date.now(),
        meta: {status: "miss", layer: "origin", ageMs: 0},
    }),
    warmL1BatchFromDistributedCache: async () => ({
        checkedL2Keys: new Set<string>(),
        staleL2Fallbacks: new Map(),
    }),
}));

describe("GET /api/bus", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("returns 400 when neither routeName nor routeIds is provided", async () => {
        const req = new NextRequest("http://localhost:3000/api/bus?cityCode=32020");
        const res = await GET(req);
        expect(res.status).toBe(400);
        const body = await res.json();
        expect(body.error).toContain("routeName");
    });

    it("returns 400 for invalid routeName parameter", async () => {
        const req = new NextRequest("http://localhost:3000/api/bus?routeName=$$$bad$$$&cityCode=32020");
        const res = await GET(req);
        expect(res.status).toBe(400);
        const body = await res.json();
        expect(body.error).toBe("Invalid routeName parameter");
    });

    it("resolves routeName to city-filtered routeIds and batches bus locations", async () => {
        mockGetCachedCityRoutes.mockResolvedValue({
            data: [
                {routeid: "WJB251000068", routeno: "30"},
                {routeid: "WJB251000376", routeno: "30"},
                {routeid: "WJB251000999", routeno: "34"},
            ],
            timestamp: Date.now(),
        });

        mockFetchBusLocations.mockImplementation(async (routeId: string) => [
            {
                routeid: routeId,
                routenm: "30",
                vehicleno: `V-${routeId.slice(-3)}`,
                nodenm: "Station",
                gpslati: 37.34,
                gpslong: 127.92,
            },
        ]);

        const req = new NextRequest("http://localhost:3000/api/bus?routeName=30&cityCode=32020");
        const res = await GET(req);
        expect(res.status).toBe(200);

        const body = await res.json();
        expect(mockGetCachedCityRoutes).toHaveBeenCalledWith("32020", "30");
        expect(body.data).toHaveLength(2);
        expect(body.meta.routeName).toBe("30");
        expect(body.meta.routes).toEqual(["WJB251000068", "WJB251000376"]);
        expect(res.headers.get("Cache-Control")).toContain("s-maxage=10");
        expect(res.headers.get("X-Batch-Routes-Count")).toBe("2");
    });

    it("returns empty 200 with no-store when routeName has no matching routes", async () => {
        mockGetCachedCityRoutes.mockResolvedValue({
            data: [{routeid: "WJB251000068", routeno: "30"}],
            timestamp: Date.now(),
        });

        const req = new NextRequest("http://localhost:3000/api/bus?routeName=99999&cityCode=32020");
        const res = await GET(req);
        expect(res.status).toBe(200);

        const body = await res.json();
        expect(body.data).toEqual([]);
        expect(body.meta.routes).toEqual([]);
        expect(body.meta.routeName).toBe("99999");
        expect(body.meta.degraded).toBe(false);
        expect(res.headers.get("Cache-Control")).toBe("no-store");
    });

    it("preserves backward compatibility for explicit routeIds query", async () => {
        mockFetchBusLocations.mockImplementation(async (routeId: string) => [
            {
                routeid: routeId,
                routenm: "30",
                vehicleno: "1234",
                nodenm: "Stop",
                gpslati: 37.34,
                gpslong: 127.92,
            },
        ]);

        const req = new NextRequest(
            "http://localhost:3000/api/bus?routeIds=WJB251000068,WJB251000376&cityCode=32020"
        );
        const res = await GET(req);
        expect(res.status).toBe(200);

        const body = await res.json();
        expect(body.data).toHaveLength(2);
        expect(body.meta.routes).toEqual(["WJB251000068", "WJB251000376"]);
        expect(mockGetCachedCityRoutes).not.toHaveBeenCalled();
    });

    it("omits inService:false when routeName lookup failed in degraded state", async () => {
        mockGetCachedCityRoutes.mockResolvedValue({
            data: [],
            timestamp: Date.now(),
            meta: {status: "fallback", layer: "origin", ageMs: 0, degraded: true},
        });

        const req = new NextRequest("http://localhost:3000/api/bus?routeName=30&cityCode=32020");
        const res = await GET(req);
        expect(res.status).toBe(200);

        const body = await res.json();
        expect(body.meta.degraded).toBe(true);
        expect(body.meta.inService).toBeUndefined();
        expect(res.headers.get("X-Cache-Degraded")).toBe("true");
        expect(res.headers.get("Cache-Control")).toBe("no-store");
    });

    it("extends CDN Cache-Control when route is outside operating service window", async () => {
        mockFetchBusLocations.mockResolvedValueOnce([]);
        mockGetClientPollHint.mockReturnValueOnce({inService: false, nextPollAfterMs: 180000});

        const req = new NextRequest("http://localhost:3000/api/bus?routeIds=WJB251000068&cityCode=32020");
        const res = await GET(req);
        expect(res.status).toBe(200);
        expect(res.headers.get("Cache-Control")).toContain("s-maxage=60");
    });

    it("propagates non-zero ageMs from underlying cached route responses", async () => {
        const cacheServer = await import("@shared/cache/server");
        const getSpy = vi.spyOn(cacheServer, "getCachedOrFetch").mockResolvedValueOnce({
            data: [{
                routeid: "WJB251000068",
                routenm: "30",
                vehicleno: "1234",
                nodenm: "Stop",
                gpslati: 37.34,
                gpslong: 127.92,
            }],
            timestamp: Date.now(),
            meta: {status: "hit", layer: "memory", ageMs: 4200},
        });

        const req = new NextRequest("http://localhost:3000/api/bus?routeIds=WJB251000068&cityCode=32020");
        const res = await GET(req);
        const body = await res.json();

        expect(res.status).toBe(200);
        expect(body.meta.ageMs).toBe(4200);
        getSpy.mockRestore();
    });
});
