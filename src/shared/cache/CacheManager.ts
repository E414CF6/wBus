export interface CacheManagerOptions {
    maxSize?: number;
    /** Optional default Time-To-Live in milliseconds */
    ttlMs?: number;
    /** Optional localStorage prefix for persistent client-side L2 caching */
    storagePrefix?: string;
    /** Maximum number of persistent localStorage entries under storagePrefix (default: 30) */
    maxStorageEntries?: number;
}

interface CacheEntry<T> {
    value: T;
    expiresAt: number | null;
}

interface PersistedEnvelope<T> {
    v: T;
    e: number | null;
    t: number;
}

/**
 * Generic cache manager for storing and retrieving data with memory management,
 * optional TTL expiration, request coalescing, and optional L2 localStorage persistence.
 */
export class CacheManager<T> {
    private cache: Map<string, CacheEntry<T>> = new Map();
    private pendingRequests: Map<string, Promise<T>> = new Map();
    private readonly maxSize: number;
    private readonly defaultTtlMs: number | null;
    private readonly storagePrefix: string | null;
    private readonly maxStorageEntries: number;
    private storageKeyIndex: Set<string> | null = null;

    /**
     * Create a new cache manager
     * @param maxSizeOrOptions - Maximum number of items to store (default: 100) or configuration object
     */
    constructor(maxSizeOrOptions: number | CacheManagerOptions = 100) {
        if (typeof maxSizeOrOptions === "number") {
            this.maxSize = maxSizeOrOptions;
            this.defaultTtlMs = null;
            this.storagePrefix = null;
            this.maxStorageEntries = 30;
        } else {
            this.maxSize = maxSizeOrOptions.maxSize ?? 100;
            this.defaultTtlMs = maxSizeOrOptions.ttlMs ?? null;
            this.storagePrefix = maxSizeOrOptions.storagePrefix ?? null;
            this.maxStorageEntries = maxSizeOrOptions.maxStorageEntries ?? 30;
        }
    }

    /**
     * Get cache size
     * @internal Used for monitoring and testing
     */
    get size(): number {
        return this.cache.size;
    }

    /**
     * Get cached data or return null if not found or expired
     */
    get(key: string): T | null {
        const entry = this.cache.get(key);
        if (entry !== undefined) {
            if (entry.expiresAt !== null && Date.now() > entry.expiresAt) {
                this.cache.delete(key);
                this.removeFromStorage(key);
                return null;
            }
            // Refresh key position to end of Map for LRU order
            this.cache.delete(key);
            this.cache.set(key, entry);
            return entry.value;
        }

        // L2 Persistent Storage fallback (Browser only)
        if (this.storagePrefix) {
            const persisted = this.readFromStorage(key);
            if (persisted !== null) {
                if (this.cache.size >= this.maxSize) {
                    this.evictLRU();
                }
                this.cache.set(key, persisted);
                return persisted.value;
            }
        }

        return null;
    }

    /**
     * Set data in cache with automatic LRU eviction and optional L2 persistence
     */
    set(key: string, value: T, customTtlMs?: number): void {
        const ttl = customTtlMs ?? this.defaultTtlMs;
        const expiresAt = ttl && ttl > 0 ? Date.now() + ttl : null;

        if (this.cache.has(key)) {
            this.cache.delete(key);
        } else if (this.cache.size >= this.maxSize) {
            this.evictLRU();
        }
        this.cache.set(key, {value, expiresAt});

        if (this.storagePrefix && value !== null && value !== undefined) {
            this.writeToStorage(key, value, expiresAt);
        }
    }

    /**
     * Delete a specific key from the cache
     */
    // noinspection JSUnusedGlobalSymbols
    delete(key: string): void {
        this.cache.delete(key);
        this.pendingRequests.delete(key);
        this.removeFromStorage(key);
    }

    /**
     * Clear all cache
     */
    clear(): void {
        this.cache.clear();
        this.pendingRequests.clear();
        this.clearStorage();
    }

    /**
     * Get or fetch data with automatic deduplication of concurrent requests
     * If data is cached, return it immediately
     * If a request is pending, return the pending promise
     * Otherwise, execute the fetch function and cache the result
     */
    async getOrFetch(
        key: string,
        fetchFn: () => Promise<T>,
        customTtlMs?: number,
        shouldCache?: (data: T) => boolean
    ): Promise<T> {
        // Return cached data if available and valid
        const cached = this.get(key);
        if (cached !== null) {
            return cached;
        }

        // Return a pending request if one exists
        const pending = this.pendingRequests.get(key);
        if (pending) {
            return pending;
        }

        // Create a new request
        const promise = fetchFn()
            .then((data) => {
                if (!shouldCache || shouldCache(data)) {
                    this.set(key, data, customTtlMs);
                }
                return data;
            })
            .finally(() => {
                this.pendingRequests.delete(key);
            });

        this.pendingRequests.set(key, promise);
        return promise;
    }

    /**
     * Get all keys in cache
     * @internal Used for debugging and testing
     */
    // noinspection JSUnusedGlobalSymbols
    keys(): string[] {
        return Array.from(this.cache.keys());
    }

    /**
     * Evict the least recently used item from the cache
     */
    private evictLRU(): void {
        const oldestKey = this.cache.keys().next().value;
        if (oldestKey !== undefined) {
            this.cache.delete(oldestKey);
            this.pendingRequests.delete(oldestKey);
        }
    }

    private readFromStorage(key: string): CacheEntry<T> | null {
        if (!this.storagePrefix || typeof window === "undefined") return null;
        try {
            const storageKey = `${this.storagePrefix}${key}`;
            const raw = localStorage.getItem(storageKey);
            if (!raw) return null;
            const parsed = JSON.parse(raw) as PersistedEnvelope<T>;
            if (!parsed || typeof parsed !== "object" || !("v" in parsed)) {
                localStorage.removeItem(storageKey);
                return null;
            }
            if (parsed.e !== null && Date.now() > parsed.e) {
                localStorage.removeItem(storageKey);
                return null;
            }
            return {value: parsed.v, expiresAt: parsed.e ?? null};
        } catch {
            return null;
        }
    }

    private ensureStorageKeyIndex(): Set<string> {
        if (this.storageKeyIndex !== null) {
            return this.storageKeyIndex;
        }
        const index = new Set<string>();
        if (this.storagePrefix && typeof window !== "undefined") {
            try {
                for (let i = 0; i < localStorage.length; i++) {
                    const k = localStorage.key(i);
                    if (k && k.startsWith(this.storagePrefix)) {
                        index.add(k);
                    }
                }
            } catch {
                // Ignore
            }
        }
        this.storageKeyIndex = index;
        return index;
    }

    private writeToStorage(key: string, value: T, expiresAt: number | null): void {
        if (!this.storagePrefix || typeof window === "undefined") return;
        const storageKey = `${this.storagePrefix}${key}`;
        const envelope: PersistedEnvelope<T> = {
            v: value,
            e: expiresAt,
            t: Date.now(),
        };
        const serialized = JSON.stringify(envelope);

        try {
            this.pruneStorageIfNeeded(storageKey);
            localStorage.setItem(storageKey, serialized);
            this.ensureStorageKeyIndex().add(storageKey);
        } catch {
            // QuotaExceededError: evict oldest entries with our prefix and retry once
            try {
                this.evictOldestStorageEntries(Math.max(1, Math.floor(this.maxStorageEntries / 2)));
                localStorage.setItem(storageKey, serialized);
                this.ensureStorageKeyIndex().add(storageKey);
            } catch {
                // Ignore if still full
            }
        }
    }

    private pruneStorageIfNeeded(incomingStorageKey: string): void {
        if (!this.storagePrefix || typeof window === "undefined") return;
        const index = this.ensureStorageKeyIndex();
        const existingCount = index.has(incomingStorageKey) ? index.size - 1 : index.size;
        if (existingCount >= this.maxStorageEntries) {
            this.evictOldestStorageEntries(existingCount - this.maxStorageEntries + 1);
        }
    }

    private evictOldestStorageEntries(countToEvict: number): void {
        if (!this.storagePrefix || typeof window === "undefined") return;
        try {
            const index = this.ensureStorageKeyIndex();
            const entries: Array<{ storageKey: string; timestamp: number }> = [];
            const now = Date.now();
            for (const k of Array.from(index)) {
                try {
                    const raw = localStorage.getItem(k);
                    if (!raw) {
                        index.delete(k);
                        continue;
                    }
                    const parsed = JSON.parse(raw) as PersistedEnvelope<unknown>;
                    if (parsed.e !== null && now > parsed.e) {
                        localStorage.removeItem(k);
                        index.delete(k);
                        countToEvict--;
                        continue;
                    }
                    entries.push({storageKey: k, timestamp: parsed.t || 0});
                } catch {
                    localStorage.removeItem(k);
                    index.delete(k);
                    countToEvict--;
                }
            }
            if (countToEvict <= 0) return;
            entries.sort((a, b) => a.timestamp - b.timestamp);
            for (let i = 0; i < Math.min(countToEvict, entries.length); i++) {
                localStorage.removeItem(entries[i].storageKey);
                index.delete(entries[i].storageKey);
            }
        } catch {
            // Ignore
        }
    }

    private removeFromStorage(key: string): void {
        if (!this.storagePrefix || typeof window === "undefined") return;
        try {
            const storageKey = `${this.storagePrefix}${key}`;
            localStorage.removeItem(storageKey);
            this.storageKeyIndex?.delete(storageKey);
        } catch {
            // Ignore
        }
    }

    private clearStorage(): void {
        if (!this.storagePrefix || typeof window === "undefined") return;
        try {
            const toRemove = Array.from(this.ensureStorageKeyIndex());
            for (const k of toRemove) localStorage.removeItem(k);
            this.storageKeyIndex?.clear();
        } catch {
            // Ignore
        }
    }
}
