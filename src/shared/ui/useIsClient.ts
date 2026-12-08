"use client";

import {useSyncExternalStore} from "react";

const emptySubscribe = () => () => {
};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

/**
 * Hydration-safe client environment check using `useSyncExternalStore`.
 * Returns `false` during SSR/hydration and `true` after client mount.
 */
export function useIsClient(): boolean {
    return useSyncExternalStore(emptySubscribe, getClientSnapshot, getServerSnapshot);
}
