import {afterEach, describe, expect, it, vi} from "vitest";
import {distributedCache, resetDistributedCacheClientForTest} from "./distributedCache";
import {getCachedOrFetch, invalidateCacheByPrefix, invalidateCacheByPrefixAsync} from "./client";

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
});
