"use client";

import {useCallback, useEffect, useRef, useState} from "react";

export interface UseSyncedLocalStorageOptions<T> {
    storageKey: string;
    syncEventName: string;
    defaultValue: T;
    parse: (raw: string | null) => T;
    serialize?: (value: T) => string;
}

function getSafeStorage(): Storage | null {
    try {
        if (typeof window !== "undefined" && window.localStorage) {
            return window.localStorage;
        }
    } catch {
        // Ignore restricted storage environments
    }
    return null;
}

/**
 * Dispatches a same-tab CustomEvent so sibling hooks stay synchronized with localStorage writes.
 */
export function emitLocalStorageSync(syncEventName: string): void {
    if (typeof window === "undefined") return;
    try {
        window.dispatchEvent(new CustomEvent(syncEventName));
    } catch {
        // Ignore event dispatch errors
    }
}

/**
 * Reads and parses a value from localStorage safely, returning `defaultValue` on SSR or errors.
 */
export function readSyncedLocalStorage<T>(
    storageKey: string,
    parse: (raw: string | null) => T,
    defaultValue: T
): T {
    try {
        const storage = getSafeStorage();
        if (!storage) return defaultValue;
        return parse(storage.getItem(storageKey));
    } catch {
        return defaultValue;
    }
}

/**
 * Persists a value to localStorage and emits the corresponding same-tab sync event.
 */
export function writeSyncedLocalStorage<T>(
    storageKey: string,
    syncEventName: string,
    value: T,
    serialize: (value: T) => string = JSON.stringify
): void {
    try {
        const storage = getSafeStorage();
        if (storage) {
            storage.setItem(storageKey, serialize(value));
        }
    } catch {
        // Ignore storage quota or security errors
    }
    emitLocalStorageSync(syncEventName);
}

/**
 * SSR-safe localStorage hook with cross-tab (`storage`) and same-tab (`CustomEvent`) synchronization.
 */
export function useSyncedLocalStorage<T>({
                                             storageKey,
                                             syncEventName,
                                             defaultValue,
                                             parse,
                                             serialize = JSON.stringify,
                                         }: UseSyncedLocalStorageOptions<T>): {
    value: T;
    setValue: (next: T | ((prev: T) => T)) => T;
} {
    const [value, setValueState] = useState<T>(defaultValue);

    const parseRef = useRef(parse);
    const defaultValueRef = useRef(defaultValue);
    const serializeRef = useRef(serialize);

    useEffect(() => {
        parseRef.current = parse;
        defaultValueRef.current = defaultValue;
        serializeRef.current = serialize;
    }, [parse, defaultValue, serialize]);

    const syncFromStorage = useCallback(() => {
        setValueState(
            readSyncedLocalStorage(storageKey, parseRef.current, defaultValueRef.current)
        );
    }, [storageKey]);

    useEffect(() => {
        if (typeof window === "undefined") return;
        let frameId: number | null = requestAnimationFrame(() => {
            frameId = null;
            syncFromStorage();
        });

        const scheduleSync = () => {
            if (frameId !== null) {
                cancelAnimationFrame(frameId);
            }
            frameId = requestAnimationFrame(() => {
                frameId = null;
                syncFromStorage();
            });
        };

        const handleStorage = (event: StorageEvent) => {
            if (event.key !== null && event.key !== storageKey) return;
            scheduleSync();
        };

        window.addEventListener(syncEventName, scheduleSync);
        window.addEventListener("storage", handleStorage);
        return () => {
            if (frameId !== null) {
                cancelAnimationFrame(frameId);
            }
            window.removeEventListener(syncEventName, scheduleSync);
            window.removeEventListener("storage", handleStorage);
        };
    }, [storageKey, syncEventName, syncFromStorage]);

    const setValue = useCallback(
        (nextOrUpdater: T | ((prev: T) => T)): T => {
            const current = readSyncedLocalStorage(
                storageKey,
                parseRef.current,
                defaultValueRef.current
            );
            const next =
                typeof nextOrUpdater === "function"
                    ? (nextOrUpdater as (prev: T) => T)(current)
                    : nextOrUpdater;

            setValueState(next);
            writeSyncedLocalStorage(storageKey, syncEventName, next, serializeRef.current);
            return next;
        },
        [storageKey, syncEventName]
    );

    return {value, setValue};
}
