import {CacheManager} from "@shared/cache/CacheManager";
import {
    DEFAULT_CACHE_TTL_SECONDS,
    DEFAULT_STALE_IF_ERROR_SECONDS,
    DEFAULT_STALE_WHILE_REVALIDATE_SECONDS,
} from "@shared/cache/cachePolicy";
import {trackBackgroundPromise} from "@shared/cache/background";
import {distributedCache} from "@shared/cache/distributedCache";
import type {CachedData} from "./types";

/**
 * In-Memory + Optional L2 Redis Client for Transit Telemetry Caching
 *
 * Provides ultra-fast L1 in-memory caching with request deduplication (coalescing),
 * stale-while-revalidate background fetching, stale-if-error fallback, and optional
 * distributed Upstash Redis read/write-through for cross-container sharing.
 */

export interface CacheOptions<T = unknown> {
    ttlSeconds?: number;
    staleWhileRevalidateSeconds?: number;
    staleIfErrorSeconds?: number;
    forceRefresh?: boolean;
    shouldCache?: (data: T) => boolean;
    useDistributedCache?: boolean;
    l2TimeoutMs?: number;
    /** Skip L2 Redis GET (used after batch MGET pre-warming already checked L2). */
    skipL2Lookup?: boolean;
    /** Optional pre-loaded L2 stale fallback when skipL2Lookup is true. */
    staleFallback?: CachedData<T>;
    /** Wait for L2 Redis SET before returning (default: false — offloaded via Next.js after()). */
    awaitL2Write?: boolean;
}

const LIVE_CACHE_MAX_KEYS = 1500;
const STATIC_CACHE_MAX_KEYS = 500;
const MEMORY_CACHE_MAX_KEYS = LIVE_CACHE_MAX_KEYS + STATIC_CACHE_MAX_KEYS;
const REVALIDATE_COOLDOWN_MS = 1000;
const REVALIDATE_STATE_TTL_MS = 60 * 60 * 1000;

interface PendingRequestEntry {
    promise: Promise<CachedData<unknown>>;
    cancelled: boolean;
}

interface InvalidationRecord {
    target: string;
    isPrefix: boolean;
    seq: number;
}

const MAX_INVALIDATION_HISTORY = 200;
let invalidationSeq = 0;
const invalidationHistory: InvalidationRecord[] = [];

function recordInvalidation(target: string, isPrefix: boolean): void {
    invalidationSeq += 1;
    invalidationHistory.push({target, isPrefix, seq: invalidationSeq});
    if (invalidationHistory.length > MAX_INVALIDATION_HISTORY) {
        invalidationHistory.shift();
    }
}

function wasInvalidatedSince(key: string, sinceSeq: number): boolean {
    if (sinceSeq >= invalidationSeq) return false;
    for (let i = invalidationHistory.length - 1; i >= 0; i--) {
        const rec = invalidationHistory[i];
        if (rec.seq <= sinceSeq) break;
        if (rec.isPrefix ? key.startsWith(rec.target) : key === rec.target) {
            return true;
        }
    }
    return false;
}

const pendingRequests = new Map<string, PendingRequestEntry>();
// Isolate high-churn live telemetry from long-lived route/polyline catalogs so arrival bursts cannot evict static assets.
const liveMemoryCache = new CacheManager<CachedData<unknown>>(LIVE_CACHE_MAX_KEYS);
const staticMemoryCache = new CacheManager<CachedData<unknown>>(STATIC_CACHE_MAX_KEYS);
const revalidateState = new CacheManager<{ nextAllowedAt: number; failureCount: number }>({
    maxSize: MEMORY_CACHE_MAX_KEYS,
    ttlMs: REVALIDATE_STATE_TTL_MS,
});

function isLiveCacheKey(key: string): boolean {
    return key.startsWith("bus:") || key.startsWith("arrival:");
}

function getPoolForKey(key: string): CacheManager<CachedData<unknown>> {
    return isLiveCacheKey(key) ? liveMemoryCache : staticMemoryCache;
}

const cacheStats = {
    l1Hits: 0,
    l1StaleHits: 0,
    l2Hits: 0,
    l2StaleHits: 0,
    originFetches: 0,
    staleFallbacks: 0,
};

export function resetCacheStatsForTest(): void {
    cacheStats.l1Hits = 0;
    cacheStats.l1StaleHits = 0;
    cacheStats.l2Hits = 0;
    cacheStats.l2StaleHits = 0;
    cacheStats.originFetches = 0;
    cacheStats.staleFallbacks = 0;
}

/**
 * Synchronously inspect L1 Memory Cache without triggering a fetch.
 */
export function peekCached<T>(key: string, maxAgeSeconds?: number): CachedData<T> | null {
    const memEntry = getPoolForKey(key).get(key) as CachedData<T> | null;
    if (!memEntry) return null;
    const ageMs = Date.now() - memEntry.timestamp;
    if (maxAgeSeconds !== undefined && ageMs > maxAgeSeconds * 1000) {
        return null;
    }
    return {
        ...memEntry,
        meta: {status: "hit", layer: "memory", ageMs},
    };
}

/**
 * Directly seed or update L1 Memory Cache (e.g. during batch sync or cross-populating related keys).
 */
export function setCached<T>(key: string, data: T): CachedData<T> {
    const entry: CachedData<T> = {
        data,
        timestamp: Date.now(),
        meta: {
            status: "hit",
            layer: "memory",
            ageMs: 0,
        },
    };
    getPoolForKey(key).set(key, entry);
    return entry;
}

export function getL1CacheMetrics() {
    const liveKeys = liveMemoryCache.size;
    const staticKeys = staticMemoryCache.size;
    return {
        memoryKeys: liveKeys + staticKeys,
        maxMemoryKeys: MEMORY_CACHE_MAX_KEYS,
        pools: {
            live: {keys: liveKeys, maxKeys: LIVE_CACHE_MAX_KEYS},
            static: {keys: staticKeys, maxKeys: STATIC_CACHE_MAX_KEYS},
        },
        pendingRequests: pendingRequests.size,
        revalidateTrackedKeys: revalidateState.size,
        counters: {...cacheStats},
    };
}

function removeMatchingL1Entries(prefixList: string[]): number {
    let removed = 0;
    for (const prefix of prefixList) {
        recordInvalidation(prefix, true);
    }
    for (const pool of [liveMemoryCache, staticMemoryCache]) {
        for (const key of pool.keys()) {
            if (prefixList.some((p) => key.startsWith(p))) {
                pool.delete(key);
                revalidateState.delete(key);
                removed++;
            }
        }
    }
    for (const [key, entry] of pendingRequests.entries()) {
        if (prefixList.some((p) => key.startsWith(p))) {
            entry.cancelled = true;
            pendingRequests.delete(key);
        }
    }
    return removed;
}

/**
 * Invalidate all L1 cache entries whose key starts with any of the given prefixes,
 * and schedule distributed L2 cache prefix deletion when configured.
 */
export function invalidateCacheByPrefix(prefixes: string | string[]): number {
    const prefixList = Array.isArray(prefixes) ? prefixes : [prefixes];
    const removed = removeMatchingL1Entries(prefixList);
    for (const prefix of prefixList) {
        trackBackgroundPromise(distributedCache.delByPrefix(prefix));
    }
    return removed;
}

/**
 * Invalidate both L1 memory and L2 distributed Redis cache entries by prefix and await L2 completion.
 */
export async function invalidateCacheByPrefixAsync(prefixes: string | string[]): Promise<{
    l1Removed: number;
    l2Removed: number;
}> {
    const prefixList = Array.isArray(prefixes) ? prefixes : [prefixes];
    const l1Removed = removeMatchingL1Entries(prefixList);
    const counts = await Promise.all(prefixList.map((p) => distributedCache.delByPrefix(p)));
    const l2Removed = counts.reduce((sum, n) => sum + n, 0);
    return {l1Removed, l2Removed};
}

export interface BatchCacheWarmResult<T> {
    /** Keys already confirmed missing/stale in L2 during batch MGET so single-key calls can skip L2 GET. */
    checkedL2Keys: Set<string>;
    /** Stale L2 entries kept in memory only for stale-if-error fallback during this batch. */
    staleL2Fallbacks: Map<string, CachedData<T>>;
}

/**
 * Pre-warms L1 memory cache in a single Redis MGET round-trip for a batch of keys.
 * Only keys that are missing or expired past `ttl + swr` in L1 are queried from L2.
 */
export async function warmL1BatchFromDistributedCache<T>(
    items: Array<{ key: string; ttlSeconds: number; staleWhileRevalidateSeconds?: number }>,
    l2TimeoutMs = 300
): Promise<BatchCacheWarmResult<T>> {
    const checkedL2Keys = new Set<string>();
    const staleL2Fallbacks = new Map<string, CachedData<T>>();
    if (items.length === 0 || !distributedCache.getStatus().configured) {
        return {checkedL2Keys, staleL2Fallbacks};
    }

    const now = Date.now();
    const keysToFetch: Array<{ key: string; ttlSeconds: number; swrSeconds: number }> = [];
    const seenKeys = new Set<string>();

    for (const item of items) {
        if (seenKeys.has(item.key)) continue;
        seenKeys.add(item.key);
        const swrSeconds = item.staleWhileRevalidateSeconds ?? DEFAULT_STALE_WHILE_REVALIDATE_SECONDS;
        const memEntry = getPoolForKey(item.key).get(item.key) as CachedData<T> | null;
        if (memEntry) {
            const ageMs = now - memEntry.timestamp;
            if (ageMs <= (item.ttlSeconds + swrSeconds) * 1000) {
                continue;
            }
        }
        keysToFetch.push({key: item.key, ttlSeconds: item.ttlSeconds, swrSeconds});
    }

    if (keysToFetch.length === 0) {
        return {checkedL2Keys, staleL2Fallbacks};
    }

    const l2Values = await distributedCache.mget<CachedData<T>>(
        keysToFetch.map((k) => k.key),
        l2TimeoutMs
    );
    const afterFetchNow = Date.now();

    for (let i = 0; i < keysToFetch.length; i++) {
        const {key, ttlSeconds, swrSeconds} = keysToFetch[i];
        checkedL2Keys.add(key);
        const l2Entry = l2Values[i];
        if (!l2Entry || l2Entry.data === undefined || typeof l2Entry.timestamp !== "number") {
            continue;
        }
        const ageMs = afterFetchNow - l2Entry.timestamp;
        if (ageMs <= (ttlSeconds + swrSeconds) * 1000) {
            getPoolForKey(key).set(key, l2Entry);
        } else {
            staleL2Fallbacks.set(key, {
                ...l2Entry,
                meta: {
                    status: l2Entry.meta?.status ?? "hit",
                    layer: "redis",
                    ageMs,
                },
            });
        }
    }

    return {checkedL2Keys, staleL2Fallbacks};
}

/**
 * High-performance Cache-Aside pattern with Memory LRU + SWR.
 */
export async function getCachedOrFetch<T>(
    key: string,
    fetcher: () => Promise<T>,
    options?: CacheOptions<T>
): Promise<CachedData<T>> {
    const ttlSeconds = options?.ttlSeconds ?? DEFAULT_CACHE_TTL_SECONDS;
    const swrSeconds = options?.staleWhileRevalidateSeconds ?? DEFAULT_STALE_WHILE_REVALIDATE_SECONDS;
    const staleIfErrorSeconds = options?.staleIfErrorSeconds ?? DEFAULT_STALE_IF_ERROR_SECONDS;
    const forceRefresh = options?.forceRefresh ?? false;
    const shouldCache = options?.shouldCache;
    const useDistributedCache = options?.useDistributedCache ?? false;
    const l2TimeoutMs = options?.l2TimeoutMs ?? 400;
    const skipL2Lookup = options?.skipL2Lookup ?? false;
    const awaitL2Write = options?.awaitL2Write ?? false;
    const callSeq = invalidationSeq;
    const now = Date.now();

    // 1. Check L1 Memory Cache
    if (!forceRefresh) {
        const pool = getPoolForKey(key);
        const memEntry = pool.get(key) as CachedData<T> | null;
        if (memEntry) {
            const ageMs = now - memEntry.timestamp;
            const ttlMs = ttlSeconds * 1000;
            const swrMs = swrSeconds * 1000;

            if (ageMs <= ttlMs) {
                cacheStats.l1Hits += 1;
                return {
                    ...memEntry,
                    meta: {status: "hit", layer: "memory", ageMs},
                };
            }
            if (ageMs <= ttlMs + swrMs) {
                cacheStats.l1StaleHits += 1;
                triggerBackgroundRevalidate(key, fetcher, ttlSeconds, memEntry, shouldCache, {
                    swrSeconds,
                    staleIfErrorSeconds,
                    useDistributedCache,
                    awaitL2Write,
                });
                return {
                    ...memEntry,
                    meta: {status: "stale", layer: "memory", ageMs},
                };
            }
        }

        // 1b. Check L2 Distributed Cache (Upstash Redis) if enabled
        let l2Fallback: CachedData<T> | undefined;
        if (useDistributedCache && !skipL2Lookup) {
            const l2Entry = await distributedCache.get<CachedData<T>>(key, l2TimeoutMs);
            if (l2Entry && l2Entry.data !== undefined && typeof l2Entry.timestamp === "number") {
                const ageMs = Date.now() - l2Entry.timestamp;
                l2Fallback = {
                    ...l2Entry,
                    meta: {
                        status: l2Entry.meta?.status ?? "hit",
                        layer: "redis",
                        ageMs,
                    },
                };
                const ttlMs = ttlSeconds * 1000;
                const swrMs = swrSeconds * 1000;

                if (ageMs <= ttlMs + swrMs) {
                    pool.set(key, l2Entry);
                    if (ageMs <= ttlMs) {
                        cacheStats.l2Hits += 1;
                        return {
                            ...l2Entry,
                            meta: {status: "hit", layer: "redis", ageMs},
                        };
                    }
                    cacheStats.l2StaleHits += 1;
                    triggerBackgroundRevalidate(key, fetcher, ttlSeconds, l2Entry, shouldCache, {
                        swrSeconds,
                        staleIfErrorSeconds,
                        useDistributedCache,
                        awaitL2Write,
                    });
                    return {
                        ...l2Entry,
                        meta: {status: "stale", layer: "redis", ageMs},
                    };
                }
            }
        }

        const l1Fallback = memEntry ?? undefined;
        const preloadedL2Fallback = options?.staleFallback;
        const bestL2Fallback = l2Fallback ?? preloadedL2Fallback;
        const staleFallback =
            l1Fallback && bestL2Fallback
                ? (bestL2Fallback.timestamp > l1Fallback.timestamp ? bestL2Fallback : l1Fallback)
                : (bestL2Fallback ?? l1Fallback);

        return fetchAndStore(key, fetcher, ttlSeconds, staleFallback, staleIfErrorSeconds, shouldCache, {
            swrSeconds,
            useDistributedCache,
            awaitL2Write,
            callSeq,
        });
    }

    // 2. Cache Miss: Fetch and store
    const memEntry = (getPoolForKey(key).get(key) as CachedData<T> | null) ?? undefined;
    return fetchAndStore(key, fetcher, ttlSeconds, memEntry, staleIfErrorSeconds, shouldCache, {
        swrSeconds,
        useDistributedCache,
        awaitL2Write,
        callSeq,
    });
}

async function fetchAndStore<T>(
    key: string,
    fetcher: () => Promise<T>,
    ttlSeconds: number,
    staleFallback?: CachedData<T>,
    staleIfErrorSeconds = DEFAULT_STALE_IF_ERROR_SECONDS,
    shouldCache?: (data: T) => boolean,
    l2Options?: { swrSeconds?: number; useDistributedCache?: boolean; awaitL2Write?: boolean; callSeq?: number }
): Promise<CachedData<T>> {
    const existing = pendingRequests.get(key);
    if (existing) return existing.promise as Promise<CachedData<T>>;

    const startSeq = l2Options?.callSeq ?? invalidationSeq;
    const pendingEntry: PendingRequestEntry = {
        promise: null as unknown as Promise<CachedData<unknown>>,
        cancelled: false,
    };

    const requestPromise = (async (): Promise<CachedData<T>> => {
        try {
            cacheStats.originFetches += 1;
            const data = await fetcher();
            const invalidated = pendingEntry.cancelled || wasInvalidatedSince(key, startSeq);
            const cacheable = !invalidated && (shouldCache ? shouldCache(data) : true);
            const entry: CachedData<T> = {
                data,
                timestamp: Date.now(),
                meta: {
                    status: "miss",
                    layer: "origin",
                    ageMs: 0,
                },
            };

            if (cacheable) {
                getPoolForKey(key).set(key, entry);
                if (l2Options?.useDistributedCache) {
                    const totalL2Ttl = ttlSeconds + Math.max(l2Options.swrSeconds ?? 0, staleIfErrorSeconds);
                    if (l2Options.awaitL2Write) {
                        await distributedCache.set(key, entry, totalL2Ttl);
                    } else {
                        trackBackgroundPromise(distributedCache.set(key, entry, totalL2Ttl));
                    }
                }
            }
            return entry;
        } catch (err) {
            if (staleFallback) {
                const ageMs = Date.now() - staleFallback.timestamp;
                const maxStaleMs = (ttlSeconds + staleIfErrorSeconds) * 1000;
                if (ageMs <= maxStaleMs) {
                    cacheStats.staleFallbacks += 1;
                    return {
                        ...staleFallback,
                        meta: {
                            status: "fallback",
                            layer: staleFallback.meta?.layer === "redis" ? "redis" : "memory",
                            ageMs,
                            degraded: true,
                        },
                    };
                }
            }
            throw err;
        } finally {
            if (pendingRequests.get(key) === pendingEntry) {
                pendingRequests.delete(key);
            }
        }
    })();

    pendingEntry.promise = requestPromise as Promise<CachedData<unknown>>;
    pendingRequests.set(key, pendingEntry);
    return requestPromise;
}

function triggerBackgroundRevalidate<T>(
    key: string,
    fetcher: () => Promise<T>,
    ttlSeconds: number,
    currentData?: CachedData<T>,
    shouldCache?: (data: T) => boolean,
    l2Options?: {
        swrSeconds?: number;
        staleIfErrorSeconds?: number;
        useDistributedCache?: boolean;
        awaitL2Write?: boolean
    }
) {
    const now = Date.now();
    const state = revalidateState.get(key) || {nextAllowedAt: 0, failureCount: 0};
    if (now < state.nextAllowedAt) {
        return;
    }

    state.nextAllowedAt = now + REVALIDATE_COOLDOWN_MS;
    revalidateState.set(key, state);

    const revalidationPromise = fetchAndStore(
        key,
        fetcher,
        ttlSeconds,
        currentData,
        l2Options?.staleIfErrorSeconds ?? DEFAULT_STALE_IF_ERROR_SECONDS,
        shouldCache,
        {
            swrSeconds: l2Options?.swrSeconds,
            useDistributedCache: l2Options?.useDistributedCache,
            awaitL2Write: l2Options?.awaitL2Write,
        }
    )
        .then(() => {
            state.failureCount = 0;
            state.nextAllowedAt = 0;
            revalidateState.set(key, state);
        })
        .catch((err) => {
            state.failureCount += 1;
            const backoffMs = Math.min(10000, 1000 * 2 ** (state.failureCount - 1));
            state.nextAllowedAt = Date.now() + backoffMs;
            revalidateState.set(key, state);
            console.warn(`[CacheManager] Background revalidation failed for '${key}':`, err);
        });

    trackBackgroundPromise(revalidationPromise);
}
