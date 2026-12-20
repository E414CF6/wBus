import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {createApiHandler} from "./createApiHandler";
import {invalidateCacheByPrefix, setCached} from "@shared/cache/server";

describe("createApiHandler hardening", () => {
    beforeEach(() => {
        invalidateCacheByPrefix("handler-test:");
    });

    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it("does not store uncacheable responses when shouldCache returns false", async () => {
        const fetcher = vi.fn().mockResolvedValue([]);
        const handler = createApiHandler<string[]>({
            paramKey: "id",
            cacheKey: (id) => `handler-test:${id}`,
            fetcher,
            ttl: 3600,
            errorMessage: "Failed",
            cacheControl: "public, s-maxage=3600",
            shouldCache: (data) => data.length > 0,
            resolveCacheControl: (res) => (res.data.length === 0 ? "no-store" : "public, s-maxage=3600"),
            loggerPrefix: "/test",
        });

        const req = new Request("http://localhost/api/test/empty");
        const res1 = await handler(req, {params: Promise.resolve({id: "empty"})});
        const res2 = await handler(req, {params: Promise.resolve({id: "empty"})});

        expect(res1.headers.get("Cache-Control")).toBe("no-store");
        expect(res2.headers.get("Cache-Control")).toBe("no-store");
        expect(fetcher).toHaveBeenCalledTimes(2);
    });

    it("serves fallback data with Cache-Control: no-store when upstream fails during stale window", async () => {
        setCached("handler-test:stale-item", ["cached-value"]);
        // Force stale fallback by backdating entry isn't needed when forceRefresh=true throws and memory has fresh/stale entry
        const fetcher = vi.fn().mockRejectedValue(new Error("Upstream 502"));
        const handler = createApiHandler<string[]>({
            paramKey: "id",
            cacheKey: (id) => `handler-test:${id}`,
            fetcher,
            ttl: 60,
            errorMessage: "Failed",
            cacheControl: "public, s-maxage=60",
            loggerPrefix: "/test",
        });

        vi.stubEnv("CRON_SECRET", "handler-refresh-secret");
        const req = new Request("http://localhost/api/test/stale-item?refresh=true", {
            headers: {authorization: "Bearer handler-refresh-secret"},
        });
        const res = await handler(req, {params: Promise.resolve({id: "stale-item"})});
        const body = await res.json();

        expect(res.status).toBe(200);
        expect(body.data).toEqual(["cached-value"]);
        expect(body.meta?.degraded).toBe(true);
        expect(res.headers.get("X-Cache-Degraded")).toBe("true");
        expect(res.headers.get("Cache-Control")).toBe("no-store");
    });

    it("ignores unauthenticated refresh=true requests to prevent cache busting", async () => {
        vi.stubEnv("CRON_SECRET", "handler-refresh-secret");
        setCached("handler-test:protected-cache", ["cached-ok"]);
        const fetcher = vi.fn().mockResolvedValue(["fresh-origin"]);
        const handler = createApiHandler<string[]>({
            paramKey: "id",
            cacheKey: (id) => `handler-test:${id}`,
            fetcher,
            ttl: 60,
            errorMessage: "Failed",
            cacheControl: "public, s-maxage=60",
            loggerPrefix: "/test",
        });

        const req = new Request("http://localhost/api/test/protected-cache?refresh=true");
        const res = await handler(req, {params: Promise.resolve({id: "protected-cache"})});
        const body = await res.json();

        expect(res.status).toBe(200);
        expect(body.data).toEqual(["cached-ok"]);
        expect(fetcher).not.toHaveBeenCalled();
    });

    it("parses request URL once and injects ctx.url and ctx.searchParams to callbacks", async () => {
        const seenCities: string[] = [];
        const handler = createApiHandler<string>({
            paramKey: "id",
            cacheKey: (id, ctx) => {
                const city = ctx.searchParams.get("cityCode") ?? "32020";
                seenCities.push(city);
                return `handler-test:${city}:${id}`;
            },
            fetcher: async (id, ctx) => `${ctx.url.pathname}:${ctx.searchParams.get("cityCode")}:${id}`,
            ttl: (_id, ctx) => (ctx.searchParams.get("cityCode") === "11000" ? 15 : 30),
            errorMessage: "Failed",
            loggerPrefix: "/test",
        });

        const req = new Request("http://localhost/api/test/r1?cityCode=11000");
        const res = await handler(req, {params: Promise.resolve({id: "r1"})});
        const body = await res.json();

        expect(res.status).toBe(200);
        expect(body.data).toBe("/api/test/r1:11000:r1");
        expect(seenCities).toEqual(["11000"]);
    });
});
