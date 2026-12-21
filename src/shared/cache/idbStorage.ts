/**
 * Lightweight IndexedDB Key-Value Adapter for Client Caching (Phase 3)
 *
 * Moves large semi-static transit payloads (route catalogs, OSRM polylines) off quota-limited
 * synchronous `localStorage` (~5MB cap) into asynchronous IndexedDB, while preserving a clean
 * no-op fallback during SSR, unit tests, or restricted private-browsing contexts.
 */

const DB_NAME = "wbus-cache-v1";
const STORE_NAME = "kv";
const DB_VERSION = 1;

interface IdbRecord<T> {
    value: T;
    expiresAt: number | null;
    updatedAt?: number;
}

const DEFAULT_PREFIX_CAP = 80;
let dbPromise: Promise<IDBDatabase | null> | null = null;

function resetDbHandle(): void {
    dbPromise = null;
}

export function resetIdbConnectionForTest(): void {
    dbPromise = null;
}

function openDb(): Promise<IDBDatabase | null> {
    if (typeof indexedDB === "undefined") return Promise.resolve(null);
    if (dbPromise) return dbPromise;

    const promise = new Promise<IDBDatabase | null>((resolve) => {
        try {
            const req = indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    db.createObjectStore(STORE_NAME);
                }
            };
            req.onsuccess = () => {
                const db = req.result;
                db.onversionchange = () => {
                    try {
                        db.close();
                    } catch {
                        // Ignore close errors
                    }
                    resetDbHandle();
                };
                db.onclose = () => {
                    resetDbHandle();
                };
                resolve(db);
            };
            req.onerror = () => {
                resetDbHandle();
                resolve(null);
            };
            req.onblocked = () => {
                resetDbHandle();
                resolve(null);
            };
        } catch {
            resetDbHandle();
            resolve(null);
        }
    });

    dbPromise = promise;
    return promise;
}

export async function idbGet<T>(key: string): Promise<T | null> {
    const db = await openDb();
    if (!db) return null;

    return new Promise<T | null>((resolve) => {
        try {
            const tx = db.transaction(STORE_NAME, "readonly");
            const store = tx.objectStore(STORE_NAME);
            const req = store.get(key);
            req.onsuccess = () => {
                const record = req.result as IdbRecord<T> | undefined;
                if (!record) {
                    resolve(null);
                    return;
                }
                if (record.expiresAt !== null && Date.now() > record.expiresAt) {
                    void idbDelete(key);
                    resolve(null);
                    return;
                }
                resolve(record.value);
            };
            req.onerror = () => resolve(null);
        } catch {
            resolve(null);
        }
    });
}

export async function idbSet<T>(key: string, value: T, ttlMs?: number | null): Promise<boolean> {
    const db = await openDb();
    if (!db) return false;

    const record: IdbRecord<T> = {
        value,
        expiresAt: ttlMs && ttlMs > 0 ? Date.now() + ttlMs : null,
        updatedAt: Date.now(),
    };

    return new Promise<boolean>((resolve) => {
        try {
            const tx = db.transaction(STORE_NAME, "readwrite");
            const store = tx.objectStore(STORE_NAME);
            const req = store.put(record, key);
            req.onsuccess = () => resolve(true);
            req.onerror = () => resolve(false);
        } catch {
            resolve(false);
        }
    });
}

/**
 * Remove expired records and cap entry counts per key prefix to keep IndexedDB bounded.
 */
export async function idbPrune(prefixCaps: Record<string, number> = {}): Promise<number> {
    const db = await openDb();
    if (!db) return 0;

    return new Promise<number>((resolve) => {
        let deleted = 0;
        const now = Date.now();
        const buckets = new Map<string, Array<{ key: IDBValidKey; updatedAt: number }>>();
        const prefixes = Object.keys(prefixCaps);

        try {
            const tx = db.transaction(STORE_NAME, "readwrite");
            const store = tx.objectStore(STORE_NAME);
            const cursorReq = store.openCursor();

            cursorReq.onsuccess = () => {
                const cursor = cursorReq.result;
                if (!cursor) {
                    for (const [prefix, entries] of buckets.entries()) {
                        const cap = prefixCaps[prefix] ?? DEFAULT_PREFIX_CAP;
                        if (entries.length <= cap) continue;
                        entries.sort((a, b) => a.updatedAt - b.updatedAt);
                        const excess = entries.length - cap;
                        for (let i = 0; i < excess; i++) {
                            store.delete(entries[i].key);
                            deleted++;
                        }
                    }
                    return;
                }

                const record = cursor.value as IdbRecord<unknown> | undefined;
                const keyStr = String(cursor.key);
                if (record && record.expiresAt !== null && now > record.expiresAt) {
                    cursor.delete();
                    deleted++;
                } else {
                    const matchedPrefix = prefixes.find((p) => keyStr.startsWith(p));
                    if (matchedPrefix) {
                        const list = buckets.get(matchedPrefix) ?? [];
                        list.push({key: cursor.key, updatedAt: record?.updatedAt ?? 0});
                        buckets.set(matchedPrefix, list);
                    }
                }
                cursor.continue();
            };

            tx.oncomplete = () => resolve(deleted);
            tx.onerror = () => resolve(deleted);
            tx.onabort = () => resolve(deleted);
        } catch {
            resolve(deleted);
        }
    });
}

export async function idbDelete(key: string): Promise<void> {
    const db = await openDb();
    if (!db) return;

    await new Promise<void>((resolve) => {
        try {
            const tx = db.transaction(STORE_NAME, "readwrite");
            const store = tx.objectStore(STORE_NAME);
            const req = store.delete(key);
            req.onsuccess = () => resolve();
            req.onerror = () => resolve();
        } catch {
            resolve();
        }
    });
}

export async function idbClear(): Promise<void> {
    const db = await openDb();
    if (!db) return;

    await new Promise<void>((resolve) => {
        try {
            const tx = db.transaction(STORE_NAME, "readwrite");
            const store = tx.objectStore(STORE_NAME);
            const req = store.clear();
            req.onsuccess = () => resolve();
            req.onerror = () => resolve();
        } catch {
            resolve();
        }
    });
}
