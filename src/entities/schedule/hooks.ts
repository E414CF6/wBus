"use client";

import useSWR, {useSWRConfig} from "swr";
import {useCallback, useEffect, useState} from "react";

import type {BusCacheData, CacheMetadata, ScheduleApiResponse} from "./types";
import {idbGet, idbSet} from "@shared/cache/browser";
import {STORAGE_KEYS} from "@shared/config/env";
import {UI_TEXT} from "@shared/config/locale";

const SCHEDULE_IDB_TTL_MS = 24 * 60 * 60 * 1000;
let legacyScheduleCleaned = false;

function cleanupLegacyScheduleStorage(): void {
    if (legacyScheduleCleaned || typeof window === "undefined") return;
    legacyScheduleCleaned = true;
    try {
        localStorage.removeItem(STORAGE_KEYS.SCHEDULE_CACHE);
    } catch {
        // Ignore storage errors
    }
}

const SCHEDULE_SWR_OPTIONS = {
    revalidateOnFocus: false,
    revalidateOnReconnect: true,
    revalidateIfStale: false,
    dedupingInterval: 60000,
    errorRetryCount: 2,
} as const;

type CachedScheduleSnapshot = { data: BusCacheData; meta: CacheMetadata | null };

async function getIdbScheduleFallback(): Promise<CachedScheduleSnapshot | undefined> {
    if (typeof window === "undefined") return undefined;
    cleanupLegacyScheduleStorage();
    const cached = await idbGet<CachedScheduleSnapshot>(STORAGE_KEYS.SCHEDULE_CACHE);
    if (cached?.data?.routes?.length) {
        return {
            data: cached.data,
            meta: cached.meta || null,
        };
    }
    return undefined;
}

async function fetchScheduleApi(url = "/api/schedule", persistToIdb = true): Promise<CachedScheduleSnapshot> {
    cleanupLegacyScheduleStorage();
    const res = await fetch(url);
    if (res.status === 304) {
        if (persistToIdb) {
            const local = await getIdbScheduleFallback();
            if (local) return local;
        }
        // If 304 received without body and local cache is missing, refetch without conditional cache
        const freshRes = await fetch(url, {cache: "reload"});
        const freshJson: ScheduleApiResponse = await freshRes.json();
        if (freshJson.success && freshJson.data) {
            const freshResult = {data: freshJson.data, meta: freshJson.meta || null};
            if (persistToIdb) {
                void idbSet(STORAGE_KEYS.SCHEDULE_CACHE, freshResult, SCHEDULE_IDB_TTL_MS);
            }
            return freshResult;
        }
    }
    const json: ScheduleApiResponse = await res.json();
    if (!json.success || !json.data) {
        throw new Error(json.error || UI_TEXT.API.SCHEDULE.FETCH_FAILED);
    }
    const result = {
        data: json.data,
        meta: json.meta || null,
    };
    if (persistToIdb) {
        void idbSet(STORAGE_KEYS.SCHEDULE_CACHE, result, SCHEDULE_IDB_TTL_MS);
    }
    return result;
}

export interface UseScheduleOptions {
    routeNo?: string;
    view?: "summary" | "full";
}

export function useSchedule(enabled: boolean = true, options?: UseScheduleOptions) {
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [refreshToast, setRefreshToast] = useState<{
        type: "success" | "info" | "error";
        message: string;
    } | null>(null);

    const {cache} = useSWRConfig();
    const routeNo = options?.routeNo?.trim() || undefined;
    const view = options?.view ?? "full";
    const isFullQuery = !routeNo && view === "full";

    const fullCachedSnapshot = !isFullQuery
        ? (cache.get("scheduleData")?.data as CachedScheduleSnapshot | undefined)
        : undefined;
    const hasFullCached = Boolean(fullCachedSnapshot?.data?.routes?.length);

    const swrKey = !enabled || hasFullCached
        ? null
        : isFullQuery
            ? "scheduleData"
            : `/api/schedule?${new URLSearchParams({
                ...(routeNo ? {routeNo} : {}),
                ...(view !== "full" ? {view} : {}),
            }).toString()}`;

    const {data, error, isLoading, mutate} = useSWR(
        swrKey,
        (key) => (key === "scheduleData" ? fetchScheduleApi("/api/schedule", true) : fetchScheduleApi(key, false)),
        SCHEDULE_SWR_OPTIONS
    );

    const effectiveSnapshot = hasFullCached ? fullCachedSnapshot : data;

    useEffect(() => {
        let cancelled = false;
        if (enabled && isFullQuery && !data) {
            void getIdbScheduleFallback().then((local) => {
                if (!cancelled && local) {
                    void mutate(local, false);
                }
            });
        }
        return () => {
            cancelled = true;
        };
    }, [enabled, isFullQuery, data, mutate]);

    const refresh = useCallback(async (force = true) => {
        setIsRefreshing(true);
        try {
            const endpoint = force ? "/api/schedule/refresh?force=true" : "/api/schedule";
            const method = force ? "POST" : "GET";
            const res = await fetch(endpoint, {
                method,
                ...(force ? {cache: "no-store", headers: {"Cache-Control": "no-cache"}} : {}),
            });
            const json: ScheduleApiResponse = await res.json();
            if (!json.success || !json.data) {
                throw new Error(json.error || UI_TEXT.API.SCHEDULE.REFRESH_FAILED);
            }
            const updated = {
                data: json.data,
                meta: json.meta || null,
            };
            void idbSet(STORAGE_KEYS.SCHEDULE_CACHE, updated, SCHEDULE_IDB_TTL_MS);
            await mutate(updated, false);
            if (force) {
                setRefreshToast({
                    type: json.refreshed ? "success" : "info",
                    message:
                        json.message ||
                        (json.refreshed
                            ? UI_TEXT.API.SCHEDULE.REFRESHED_TOAST
                            : UI_TEXT.API.SCHEDULE.UP_TO_DATE_TOAST),
                });
            }
        } catch (err) {
            setRefreshToast({
                type: "error",
                message: err instanceof Error ? err.message : UI_TEXT.API.SCHEDULE.REFRESH_ERROR_TOAST,
            });
        } finally {
            setIsRefreshing(false);
        }
    }, [mutate]);

    return {
        data: effectiveSnapshot?.data ?? null,
        routes: effectiveSnapshot?.data?.routes ?? [],
        meta: effectiveSnapshot?.meta ?? null,
        isLoading: isLoading && !effectiveSnapshot?.data,
        error: error ? (error instanceof Error ? error.message : UI_TEXT.API.SCHEDULE.LOAD_ERROR) : null,
        refresh,
        isRefreshing,
        refreshToast,
        clearRefreshToast: () => setRefreshToast(null),
    };
}
