import {afterEach, describe, expect, it, vi} from "vitest";
import {distributedCache, resetDistributedCacheClientForTest} from "./distributedCache";
import {
    getCachedOrFetch,
    getL1CacheMetrics,
    invalidateCacheByPrefix,
    invalidateCacheByPrefixAsync,
    peekCached,
    resetCacheStatsForTest,
    setCached,
    warmL1BatchFromDistributedCache,
} from "./client";

describe("distributedCache & L1/L2 integration", () => {
    afterEach(() => {
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
        vi.useRealTimers();
        resetDistributedCacheClientForTest();
        invalidateCacheByPrefix("dist-test:");
    });

    it("falls back cleanly to memory backend when Redis env vars are not set", async () => {
        vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
        vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
        vi.stubEnv("KV_REST_API_URL", "");
        vi.stubEnv("KV_REST_API_TOKEN", "");
        resetDistributedCacheClientForTest();

        expect(distributedCache.getStatus()).toEqual({configured: false, backend: "memory"});
        expect(await distributedCache.get("dist-test:missing")).toBeNull();
        expect(await distributedCache.set("dist-test:k", {ok: true}, 60)).toBe(false);
        expect(await distributedCache.del("dist-test:k")).toBe(false);
    });

    it("serves L1 memory cache seamlessly even when useDistributedCache is enabled without Redis", async () => {
        resetDistributedCacheClientForTest();
        const fetcher = vi.fn().mockResolvedValue(["30", "34"]);

        const first = await getCachedOrFetch("dist-test:routes", fetcher, {
            ttlSeconds: 60,
            useDistributedCache: true,
        });
        const second = await getCachedOrFetch("dist-test:routes", fetcher, {
            ttlSeconds: 60,
            useDistributedCache: true,
        });

        expect(first.data).toEqual(["30", "34"]);
        expect(first.meta?.layer).toBe("origin");
        expect(second.meta?.status).toBe("hit");
        expect(second.meta?.layer).toBe("memory");
        expect(fetcher).toHaveBeenCalledTimes(1);
    });

    it("falls back to stale L2 Redis cache on cold L1 miss when upstream fails", async () => {
        const staleEntry = {
            data: ["90", "30"],
            timestamp: Date.now() - 120_000, // 2 minutes old (> ttl+swr, < ttl+staleIfError)
            meta: {status: "miss" as const, layer: "origin" as const, ageMs: 0},
        };
        const getSpy = vi.spyOn(distributedCache, "get").mockResolvedValueOnce(staleEntry);
        const failingFetcher = vi.fn().mockRejectedValue(new Error("Upstream 503"));

        const res = await getCachedOrFetch("dist-test:cold-fallback", failingFetcher, {
            ttlSeconds: 30,
            staleWhileRevalidateSeconds: 30,
            staleIfErrorSeconds: 300,
            useDistributedCache: true,
        });

        expect(res.data).toEqual(["90", "30"]);
        expect(res.meta?.status).toBe("fallback");
        expect(res.meta?.layer).toBe("redis");
        expect(res.meta?.degraded).toBe(true);
        getSpy.mockRestore();
    });

    it("guards L2 lookup with l2TimeoutMs so slow Redis does not stall origin fetch", async () => {
        vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://mock-upstash.local");
        vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "mock-token");
        resetDistributedCacheClientForTest();

        const setSpy = vi.spyOn(distributedCache, "set").mockResolvedValueOnce(true);
        const fetchSpy = vi.fn(() => new Promise<Response>(() => undefined));
        vi.stubGlobal("fetch", fetchSpy);

        const originFetcher = vi.fn().mockResolvedValue(["origin-ok"]);

        const res = await getCachedOrFetch("dist-test:timeout", originFetcher, {
            ttlSeconds: 30,
            useDistributedCache: true,
            l2TimeoutMs: 25,
        });

        expect(res.data).toEqual(["origin-ok"]);
        expect(res.meta?.layer).toBe("origin");
        expect(originFetcher).toHaveBeenCalledTimes(1);
        expect(fetchSpy).toHaveBeenCalled();
        setSpy.mockRestore();
    });

    it("invalidates both L1 and L2 prefixes via invalidateCacheByPrefixAsync", async () => {
        const delByPrefixSpy = vi.spyOn(distributedCache, "delByPrefix").mockResolvedValueOnce(2);
        const fetcher = vi.fn().mockResolvedValue(["v1"]);

        await getCachedOrFetch("dist-test:purge:1", fetcher, {ttlSeconds: 60});
        const removed = await invalidateCacheByPrefixAsync(["dist-test:purge:"]);

        expect(delByPrefixSpy).toHaveBeenCalledWith("dist-test:purge:");
        expect(removed).toEqual({l1Removed: 1, l2Removed: 2});

        fetcher.mockResolvedValueOnce(["v2"]);
        const reloaded = await getCachedOrFetch("dist-test:purge:1", fetcher, {ttlSeconds: 60});
        expect(reloaded.data).toEqual(["v2"]);
        expect(fetcher).toHaveBeenCalledTimes(2);
        delByPrefixSpy.mockRestore();
    });

    it("prevents an invalidated in-flight fetch from repopulating L1 or L2 cache", async () => {
        const setSpy = vi.spyOn(distributedCache, "set").mockResolvedValue(true);
        let resolveFirst!: (val: string[]) => void;
        const firstPromise = new Promise<string[]>((resolve) => {
            resolveFirst = resolve;
        });

        const firstCall = getCachedOrFetch("dist-test:race:1", () => firstPromise, {
            ttlSeconds: 60,
            useDistributedCache: true,
        });

        await invalidateCacheByPrefixAsync(["dist-test:race:"]);
        resolveFirst(["stale-inflight"]);
        const staleResult = await firstCall;
        expect(staleResult.data).toEqual(["stale-inflight"]);
        expect(setSpy).not.toHaveBeenCalled();

        const freshFetcher = vi.fn().mockResolvedValue(["fresh-after-invalidation"]);
        const freshResult = await getCachedOrFetch("dist-test:race:1", freshFetcher, {ttlSeconds: 60});
        expect(freshResult.data).toEqual(["fresh-after-invalidation"]);
        expect(freshFetcher).toHaveBeenCalledTimes(1);
        setSpy.mockRestore();
    });

    it("pre-warms L1 via single MGET and skips duplicate single-key L2 GET on batch miss", async () => {
        const statusSpy = vi.spyOn(distributedCache, "getStatus").mockReturnValue({
            configured: true,
            backend: "upstash"
        });
        const now = Date.now();
        const mgetSpy = vi.spyOn(distributedCache, "mget").mockResolvedValueOnce([
            {data: ["bus-a"], timestamp: now, meta: {status: "miss", layer: "origin", ageMs: 0}},
            null,
        ]);
        const singleGetSpy = vi.spyOn(distributedCache, "get");
        const setSpy = vi.spyOn(distributedCache, "set").mockResolvedValue(true);

        const warm = await warmL1BatchFromDistributedCache<string[]>([
            {key: "dist-test:batch:a", ttlSeconds: 30, staleWhileRevalidateSeconds: 10},
            {key: "dist-test:batch:b", ttlSeconds: 30, staleWhileRevalidateSeconds: 10},
        ]);

        expect(mgetSpy).toHaveBeenCalledTimes(1);
        expect(warm.checkedL2Keys.has("dist-test:batch:a")).toBe(true);
        expect(warm.checkedL2Keys.has("dist-test:batch:b")).toBe(true);

        const fetcherA = vi.fn().mockResolvedValue(["should-not-run"]);
        const fetcherB = vi.fn().mockResolvedValue(["bus-b-origin"]);

        const resA = await getCachedOrFetch("dist-test:batch:a", fetcherA, {
            ttlSeconds: 30,
            useDistributedCache: true,
            skipL2Lookup: warm.checkedL2Keys.has("dist-test:batch:a"),
        });
        const resB = await getCachedOrFetch("dist-test:batch:b", fetcherB, {
            ttlSeconds: 30,
            useDistributedCache: true,
            skipL2Lookup: warm.checkedL2Keys.has("dist-test:batch:b"),
        });

        expect(resA.data).toEqual(["bus-a"]);
        expect(fetcherA).not.toHaveBeenCalled();
        expect(resB.data).toEqual(["bus-b-origin"]);
        expect(fetcherB).toHaveBeenCalledTimes(1);
        expect(singleGetSpy).not.toHaveBeenCalled();

        statusSpy.mockRestore();
        mgetSpy.mockRestore();
        singleGetSpy.mockRestore();
        setSpy.mockRestore();
    });

    it("isolates live cache pool bursts from static route/polyline entries and tracks hit/miss counters", async () => {
        resetCacheStatsForTest();
        setCached("polyline:32020:TEST_STATIC", {ok: true});
        for (let i = 0; i < 1600; i++) {
            setCached(`arrival:32020:STOP_${i}`, []);
        }

        expect(peekCached("polyline:32020:TEST_STATIC")).not.toBeNull();
        const metrics = getL1CacheMetrics();
        expect(metrics.pools.live.keys).toBeLessThanOrEqual(metrics.pools.live.maxKeys);
        expect(metrics.pools.static.keys).toBeGreaterThanOrEqual(1);

        const fetcher = vi.fn().mockResolvedValue(["30"]);
        await getCachedOrFetch("dist-test:counter", fetcher, {ttlSeconds: 60});
        await getCachedOrFetch("dist-test:counter", fetcher, {ttlSeconds: 60});
        expect(getL1CacheMetrics().counters.originFetches).toBe(1);
        expect(getL1CacheMetrics().counters.l1Hits).toBe(1);

        invalidateCacheByPrefix(["polyline:32020:TEST_STATIC", "arrival:32020:STOP_"]);
    });
});
