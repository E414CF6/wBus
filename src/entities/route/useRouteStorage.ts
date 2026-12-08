"use client";

import {useCallback} from "react";
import {WONJU_CITY_CODE, WONJU_DEFAULT_ROUTES} from "@entities/city/routeBoundary";
import {getBookmarkStorageKey, getRecentRoutesStorageKey} from "@shared/config/env";
import {triggerHaptic} from "@shared/utils/haptics";
import {
    readSyncedLocalStorage,
    useSyncedLocalStorage,
} from "@shared/utils/useSyncedLocalStorage";

export const WONJU_DEFAULT_BOOKMARKS: string[] = [...WONJU_DEFAULT_ROUTES];
export const EMPTY_DEFAULT_BOOKMARKS: string[] = [];

export const BOOKMARKS_SYNC_EVENT = "wbus:bookmarks-updated";
export const RECENT_ROUTES_SYNC_EVENT = "wbus:recent-routes-updated";

const EMPTY_RECENT_ROUTES: string[] = [];

function parseStringArrayWithFallback(raw: string | null, fallback: string[]): string[] {
    if (!raw) return fallback;
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : fallback;
    } catch {
        return fallback;
    }
}

function parseRecentRoutes(raw: string | null): string[] {
    return parseStringArrayWithFallback(raw, EMPTY_RECENT_ROUTES);
}

/**
 * Pure storage helpers for bookmarks
 */
export function loadBookmarksFromStorage(storageKey: string, fallback: string[]): string[] {
    if (typeof window === "undefined") return fallback;
    return readSyncedLocalStorage(
        storageKey,
        (raw) => parseStringArrayWithFallback(raw, fallback),
        fallback
    );
}

export function toggleBookmarkInList(current: string[], routeName: string): string[] {
    const exists = current.includes(routeName);
    return exists ? current.filter((r) => r !== routeName) : [...current, routeName];
}

/**
 * Pure storage helpers for recent routes
 */
export function loadRecentRoutesFromStorage(storageKey: string): string[] {
    if (typeof window === "undefined") return EMPTY_RECENT_ROUTES;
    return readSyncedLocalStorage(storageKey, parseRecentRoutes, EMPTY_RECENT_ROUTES);
}

export function updateRecentRoutesList(current: string[], routeName: string, maxCount: number = 6): string[] {
    if (!routeName) return current;
    const filtered = current.filter((r) => r !== routeName);
    return [routeName, ...filtered].slice(0, maxCount);
}

/**
 * Hook to manage city-scoped bookmarked bus routes with multi-tab & cross-component sync.
 */
export function useRouteBookmarks(cityCode: string = WONJU_CITY_CODE) {
    const storageKey = getBookmarkStorageKey(cityCode);
    const defaultBookmarks = cityCode === WONJU_CITY_CODE ? WONJU_DEFAULT_BOOKMARKS : EMPTY_DEFAULT_BOOKMARKS;

    const parseBookmarks = useCallback(
        (raw: string | null) => parseStringArrayWithFallback(raw, defaultBookmarks),
        [defaultBookmarks]
    );

    const {value: bookmarks, setValue: setBookmarks} = useSyncedLocalStorage<string[]>({
        storageKey,
        syncEventName: BOOKMARKS_SYNC_EVENT,
        defaultValue: defaultBookmarks,
        parse: parseBookmarks,
    });

    const isBookmarked = useCallback(
        (routeName: string) => bookmarks.includes(routeName),
        [bookmarks]
    );

    const toggleBookmark = useCallback(
        (routeName: string) => {
            if (typeof window === "undefined") return;
            let wasBookmarked = false;
            setBookmarks((current) => {
                wasBookmarked = current.includes(routeName);
                return toggleBookmarkInList(current, routeName);
            });
            triggerHaptic(wasBookmarked ? "light" : "medium");
        },
        [setBookmarks]
    );

    return {
        bookmarks,
        isBookmarked,
        toggleBookmark,
    };
}

/**
 * Hook to manage city-scoped recently viewed routes with multi-tab sync.
 */
export function useRecentRoutes(cityCode: string = WONJU_CITY_CODE, maxCount: number = 6) {
    const storageKey = getRecentRoutesStorageKey(cityCode);

    const {value: recentRoutes, setValue: setRecentRoutes} = useSyncedLocalStorage<string[]>({
        storageKey,
        syncEventName: RECENT_ROUTES_SYNC_EVENT,
        defaultValue: EMPTY_RECENT_ROUTES,
        parse: parseRecentRoutes,
    });

    const addRecentRoute = useCallback(
        (routeName: string) => {
            if (typeof window === "undefined" || !routeName) return;
            setRecentRoutes((current) => updateRecentRoutesList(current, routeName, maxCount));
        },
        [maxCount, setRecentRoutes]
    );

    return {
        recentRoutes,
        addRecentRoute,
    };
}
