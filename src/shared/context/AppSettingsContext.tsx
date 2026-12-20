"use client";

import React, {createContext, useCallback, useContext, useEffect, useMemo, useState} from "react";
import {
    type AppSettings,
    clearSettingsCookie,
    DEFAULT_APP_SETTINGS,
    readSettingsFromBrowser,
    writeSettingsToBrowser,
} from "@shared/config/settingsCookie";
import {idbClear} from "@shared/cache/idbStorage";
import {setGlobalPollingIntervalMs} from "@shared/config/pollingConfig";
import {setHapticEnabled} from "@shared/utils/haptics";

export function clearApiCacheStorage(): void {
    if (typeof window !== "undefined") {
        try {
            const keysToRemove: string[] = [];
            for (let i = 0; i < window.localStorage.length; i++) {
                const key = window.localStorage.key(i);
                if (
                    key &&
                    (key.startsWith("wbus_cached_") || key.startsWith("wbus_cache_"))
                ) {
                    keysToRemove.push(key);
                }
            }
            for (const key of keysToRemove) {
                window.localStorage.removeItem(key);
            }
        } catch {
            // Ignore localStorage failure
        }
    }
    void idbClear();
}

export function clearAllAppDataStorage(): void {
    clearSettingsCookie();
    if (typeof window !== "undefined") {
        try {
            const keysToRemove: string[] = [];
            for (let i = 0; i < window.localStorage.length; i++) {
                const key = window.localStorage.key(i);
                if (
                    key &&
                    (key.startsWith("wbus_") || key === "wonju_bus_bookmarks")
                ) {
                    keysToRemove.push(key);
                }
            }
            for (const key of keysToRemove) {
                window.localStorage.removeItem(key);
            }
        } catch {
            // Ignore localStorage failure
        }
    }
    void idbClear();
    if (typeof window !== "undefined" && "caches" in window) {
        void caches
            .keys()
            .then((keys) => Promise.all(keys.filter((k) => k.startsWith("wbus-")).map((k) => caches.delete(k))))
            .catch(() => undefined);
    }
}

interface AppSettingsContextValue {
    settings: AppSettings;
    hasLoadedSettings: boolean;
    isOnboardingOpen: boolean;
    openOnboarding: () => void;
    closeOnboarding: () => void;
    updateSettings: (patch: Partial<AppSettings>) => void;
    resetSettings: () => void;
    clearApiCache: () => void;
    clearAllAppData: () => void;
}

const DEFAULT_CONTEXT_VALUE: AppSettingsContextValue = {
    settings: DEFAULT_APP_SETTINGS,
    hasLoadedSettings: false,
    isOnboardingOpen: false,
    openOnboarding: () => undefined,
    closeOnboarding: () => undefined,
    updateSettings: () => undefined,
    resetSettings: () => undefined,
    clearApiCache: () => undefined,
    clearAllAppData: () => undefined,
};

const AppSettingsContext = createContext<AppSettingsContextValue>(DEFAULT_CONTEXT_VALUE);
const OnboardingContext = createContext<{
    isOnboardingOpen: boolean;
    openOnboarding: () => void;
    closeOnboarding: () => void;
}>({
    isOnboardingOpen: false,
    openOnboarding: () => undefined,
    closeOnboarding: () => undefined,
});

export function AppSettingsProvider({children}: { children: React.ReactNode }) {
    const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
    const [hasLoadedSettings, setHasLoadedSettings] = useState(false);
    const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);

    useEffect(() => {
        const frameId = requestAnimationFrame(() => {
            const loaded = readSettingsFromBrowser();
            setHapticEnabled(loaded.hapticEnabled);
            setGlobalPollingIntervalMs(loaded.livePollingIntervalMs);
            setSettings(loaded);
            setHasLoadedSettings(true);
            if (!loaded.hasCompletedOnboarding) {
                setIsOnboardingOpen(true);
            }
        });
        return () => cancelAnimationFrame(frameId);
    }, []);

    useEffect(() => {
        if (!hasLoadedSettings) return;
        setGlobalPollingIntervalMs(settings.livePollingIntervalMs);
    }, [hasLoadedSettings, settings.livePollingIntervalMs]);

    useEffect(() => {
        if (!hasLoadedSettings || typeof document === "undefined") return;
        document.documentElement.classList.toggle("reduce-motion", settings.reduceMotion);
        document.documentElement.style.fontSize = settings.fontScale === "large" ? "17.5px" : "";
    }, [hasLoadedSettings, settings.reduceMotion, settings.fontScale]);

    const openOnboarding = useCallback(() => {
        setIsOnboardingOpen(true);
    }, []);

    const closeOnboarding = useCallback(() => {
        setIsOnboardingOpen(false);
        setSettings((prev) => {
            if (prev.hasCompletedOnboarding) return prev;
            const next: AppSettings = {
                ...prev,
                hasCompletedOnboarding: true,
            };
            writeSettingsToBrowser(next);
            return next;
        });
    }, []);

    const updateSettings = useCallback((patch: Partial<AppSettings>) => {
        setSettings((prev) => {
            const next: AppSettings = {
                ...prev,
                ...patch,
            };
            if (patch.hapticEnabled !== undefined) {
                setHapticEnabled(next.hapticEnabled);
            }
            writeSettingsToBrowser(next);
            return next;
        });
    }, []);

    const resetSettings = useCallback(() => {
        const next: AppSettings = {
            ...DEFAULT_APP_SETTINGS,
            hasCompletedOnboarding: true,
        };
        setHapticEnabled(next.hapticEnabled);
        setSettings(next);
        writeSettingsToBrowser(next);
    }, []);

    const clearApiCache = useCallback(() => {
        clearApiCacheStorage();
    }, []);

    const clearAllAppData = useCallback(() => {
        clearAllAppDataStorage();
        const next = {...DEFAULT_APP_SETTINGS};
        setHapticEnabled(next.hapticEnabled);
        setSettings(next);
    }, []);

    const value = useMemo<AppSettingsContextValue>(
        () => ({
            settings,
            hasLoadedSettings,
            isOnboardingOpen,
            openOnboarding,
            closeOnboarding,
            updateSettings,
            resetSettings,
            clearApiCache,
            clearAllAppData,
        }),
        [
            settings,
            hasLoadedSettings,
            isOnboardingOpen,
            openOnboarding,
            closeOnboarding,
            updateSettings,
            resetSettings,
            clearApiCache,
            clearAllAppData,
        ]
    );

    const onboardingValue = useMemo(
        () => ({
            isOnboardingOpen,
            openOnboarding,
            closeOnboarding,
        }),
        [isOnboardingOpen, openOnboarding, closeOnboarding]
    );

    return (
        <AppSettingsContext.Provider value={value}>
            <OnboardingContext.Provider value={onboardingValue}>
                {children}
            </OnboardingContext.Provider>
        </AppSettingsContext.Provider>
    );
}

export function useAppSettings(): AppSettingsContextValue {
    return useContext(AppSettingsContext);
}

export function useOnboarding() {
    return useContext(OnboardingContext);
}
