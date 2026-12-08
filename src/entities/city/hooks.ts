"use client";

import {useCallback} from "react";
import {STORAGE_KEYS} from "@shared/config/env";
import {triggerHaptic} from "@shared/utils/haptics";
import {
    readSyncedLocalStorage,
    useSyncedLocalStorage,
    writeSyncedLocalStorage,
} from "@shared/utils/useSyncedLocalStorage";

export const FAVORITE_CITIES_SYNC_EVENT = "wbus:favorite-cities-updated";

const EMPTY_FAVORITE_CITIES: string[] = [];

function parseFavoriteCityCodes(raw: string | null): string[] {
    if (!raw) return EMPTY_FAVORITE_CITIES;
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : EMPTY_FAVORITE_CITIES;
    } catch {
        return EMPTY_FAVORITE_CITIES;
    }
}

/**
 * Pure helper to read favorite city codes from localStorage.
 */
export function getFavoriteCityCodesFromStorage(): string[] {
    return readSyncedLocalStorage(
        STORAGE_KEYS.FAVORITE_CITIES,
        parseFavoriteCityCodes,
        EMPTY_FAVORITE_CITIES
    );
}

/**
 * Pure helper to persist favorite city codes to localStorage.
 */
export function saveFavoriteCityCodesToStorage(codes: string[]): void {
    writeSyncedLocalStorage(
        STORAGE_KEYS.FAVORITE_CITIES,
        FAVORITE_CITIES_SYNC_EVENT,
        codes
    );
}

/**
 * Pure helper to toggle a city code within an array of city codes.
 */
export function toggleCityCodeInList(current: string[], code: string): string[] {
    return current.includes(code)
        ? current.filter((c) => c !== code)
        : [...current, code];
}

/**
 * Hook for managing user's bookmarked / favorite cities stored in localStorage.
 */
export function useFavoriteCities() {
    const {value: favoriteCityCodes, setValue: setFavoriteCityCodes} = useSyncedLocalStorage<string[]>({
        storageKey: STORAGE_KEYS.FAVORITE_CITIES,
        syncEventName: FAVORITE_CITIES_SYNC_EVENT,
        defaultValue: EMPTY_FAVORITE_CITIES,
        parse: parseFavoriteCityCodes,
    });

    const isFavoriteCity = useCallback(
        (code: string) => favoriteCityCodes.includes(code),
        [favoriteCityCodes]
    );

    const toggleFavoriteCity = useCallback(
        (code: string) => {
            if (typeof window === "undefined") return;
            let wasFavorite = false;
            setFavoriteCityCodes((current) => {
                wasFavorite = current.includes(code);
                return toggleCityCodeInList(current, code);
            });
            triggerHaptic(wasFavorite ? "light" : "medium");
        },
        [setFavoriteCityCodes]
    );

    return {
        favoriteCityCodes,
        isFavoriteCity,
        toggleFavoriteCity,
    };
}
