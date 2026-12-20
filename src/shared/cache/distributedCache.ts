import {Redis} from "@upstash/redis";

/**
 * Distributed Cache Adapter (L2 Serverless Cache)
 *
 * Uses `@upstash/redis` when UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
 * (or Vercel Marketplace KV_REST_API_URL + KV_REST_API_TOKEN) are configured.
 * Silently operates as a no-op / L1-only mode in local development or unprovisioned environments.
 */

let redisClient: Redis | null | undefined;

function getRedisClient(): Redis | null {
    if (redisClient !== undefined) return redisClient;

    const url = process.env.UPSTASH_REDIS_REST_URL?.trim() || process.env.KV_REST_API_URL?.trim();
    const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim() || process.env.KV_REST_API_TOKEN?.trim();

    if (!url || !token) {
        redisClient = null;
        return null;
    }

    try {
        redisClient = new Redis({url, token});
        return redisClient;
    } catch (err) {
        console.warn("[DistributedCache] Failed to initialize Upstash Redis client:", err);
        redisClient = null;
        return null;
    }
}

export function resetDistributedCacheClientForTest(): void {
    redisClient = undefined;
}

export interface DistributedCacheStatus {
    configured: boolean;
    backend: "upstash" | "memory";
}

export const distributedCache = {
    getStatus(): DistributedCacheStatus {
        const client = getRedisClient();
        return {
            configured: Boolean(client),
            backend: client ? "upstash" : "memory",
        };
    },

    async ping(timeoutMs = 1500): Promise<{ ok: boolean; latencyMs: number; backend: "upstash" | "memory" }> {
        const start = Date.now();
        const client = getRedisClient();
        if (!client) {
            return {ok: false, latencyMs: 0, backend: "memory"};
        }

        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
            await Promise.race([
                client.ping(),
                new Promise<never>((_, reject) => {
                    timer = setTimeout(() => reject(new Error("Redis ping timeout")), timeoutMs);
                }),
            ]);
            return {ok: true, latencyMs: Date.now() - start, backend: "upstash"};
        } catch {
            return {ok: false, latencyMs: Date.now() - start, backend: "upstash"};
        } finally {
            if (timer) clearTimeout(timer);
        }
    },

    async get<T>(key: string, timeoutMs?: number): Promise<T | null> {
        const client = getRedisClient();
        if (!client) return null;

        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
            const getPromise = client.get<T>(key);
            const value =
                timeoutMs && timeoutMs > 0
                    ? await Promise.race([
                        getPromise,
                        new Promise<null>((resolve) => {
                            timer = setTimeout(() => resolve(null), timeoutMs);
                        }),
                    ])
                    : await getPromise;
            return value ?? null;
        } catch (err) {
            console.warn(`[DistributedCache] GET failed for '${key}':`, err instanceof Error ? err.message : err);
            return null;
        } finally {
            if (timer) clearTimeout(timer);
        }
    },

    async mget<T>(keys: string[], timeoutMs?: number): Promise<Array<T | null>> {
        if (keys.length === 0) return [];
        const client = getRedisClient();
        if (!client) return keys.map(() => null);

        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
            const mgetPromise = client.mget<Array<T | null>>(...keys);
            const values =
                timeoutMs && timeoutMs > 0
                    ? await Promise.race([
                        mgetPromise,
                        new Promise<null>((resolve) => {
                            timer = setTimeout(() => resolve(null), timeoutMs);
                        }),
                    ])
                    : await mgetPromise;
            if (!Array.isArray(values)) {
                return keys.map(() => null);
            }
            return keys.map((_, idx) => values[idx] ?? null);
        } catch (err) {
            console.warn("[DistributedCache] MGET failed:", err instanceof Error ? err.message : err);
            return keys.map(() => null);
        } finally {
            if (timer) clearTimeout(timer);
        }
    },

    async set<T>(key: string, value: T, ttlSeconds?: number): Promise<boolean> {
        const client = getRedisClient();
        if (!client) return false;

        try {
            if (ttlSeconds && ttlSeconds > 0) {
                await client.set(key, value, {ex: Math.ceil(ttlSeconds)});
            } else {
                await client.set(key, value);
            }
            return true;
        } catch (err) {
            console.warn(`[DistributedCache] SET failed for '${key}':`, err instanceof Error ? err.message : err);
            return false;
        }
    },

    async mset(
        entries: Array<{ key: string; value: unknown; ttlSeconds?: number }>
    ): Promise<boolean> {
        if (entries.length === 0) return true;
        const client = getRedisClient();
        if (!client) return false;
        if (entries.length === 1) {
            return this.set(entries[0].key, entries[0].value, entries[0].ttlSeconds);
        }

        try {
            const pipeline = client.pipeline();
            for (const entry of entries) {
                if (entry.ttlSeconds && entry.ttlSeconds > 0) {
                    pipeline.set(entry.key, entry.value, {ex: Math.ceil(entry.ttlSeconds)});
                } else {
                    pipeline.set(entry.key, entry.value);
                }
            }
            await pipeline.exec();
            return true;
        } catch (err) {
            console.warn("[DistributedCache] MSET pipeline failed:", err instanceof Error ? err.message : err);
            return false;
        }
    },

    async del(key: string): Promise<boolean> {
        const client = getRedisClient();
        if (!client) return false;

        try {
            await client.del(key);
            return true;
        } catch (err) {
            console.warn(`[DistributedCache] DEL failed for '${key}':`, err instanceof Error ? err.message : err);
            return false;
        }
    },

    async delByPrefix(prefix: string, maxIterations = 100): Promise<number> {
        const client = getRedisClient();
        if (!client || !prefix) return 0;

        let deleted = 0;
        let cursor: string | number = 0;
        let iterations = 0;

        try {
            do {
                const res: [string | number, string[]] = await client.scan(cursor, {match: `${prefix}*`, count: 100});
                const [nextCursor, keys] = res;
                if (Array.isArray(keys) && keys.length > 0) {
                    await client.del(...keys);
                    deleted += keys.length;
                }
                cursor = nextCursor;
                iterations++;
            } while (String(cursor) !== "0" && iterations < maxIterations);
        } catch (err) {
            console.warn(`[DistributedCache] delByPrefix failed for '${prefix}':`, err instanceof Error ? err.message : err);
        }

        return deleted;
    },

    async incrWithWindow(key: string, windowSeconds: number): Promise<number | null> {
        const client = getRedisClient();
        if (!client) return null;

        const ttl = Math.max(0, Math.ceil(windowSeconds));
        const script =
            ttl > 0
                ? 'local c = redis.call("INCR", KEYS[1]); if c == 1 or redis.call("TTL", KEYS[1]) < 0 then redis.call("EXPIRE", KEYS[1], tonumber(ARGV[1])); end; return c'
                : 'return redis.call("INCR", KEYS[1])';

        try {
            const count = await client.eval<string[], number>(script, [key], ttl > 0 ? [String(ttl)] : []);
            return typeof count === "number" && Number.isFinite(count) ? count : Number(count);
        } catch (err) {
            console.warn(`[DistributedCache] incrWithWindow failed for '${key}':`, err instanceof Error ? err.message : err);
            return null;
        }
    },

    async acquireLock(key: string, ttlSeconds = 5): Promise<string | null> {
        const client = getRedisClient();
        if (!client) return null;

        const token =
            typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
                ? crypto.randomUUID()
                : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        try {
            const res = await client.set(key, token, {nx: true, ex: Math.max(1, Math.ceil(ttlSeconds))});
            return res === "OK" ? token : null;
        } catch (err) {
            console.warn(`[DistributedCache] acquireLock failed for '${key}':`, err instanceof Error ? err.message : err);
            return null;
        }
    },

    async releaseLock(key: string, token: string): Promise<void> {
        const client = getRedisClient();
        if (!client) return;

        const script =
            'if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("DEL", KEYS[1]) else return 0 end';
        try {
            await client.eval(script, [key], [token]);
        } catch {
            // Ignore lock release failure (bounded by TTL)
        }
    },
};
