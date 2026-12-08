"use client";

import {setWorkerUrl} from "maplibre-gl";

const MAPLIBRE_WORKER_URL = "/workers/maplibre-gl-worker.mjs";
let isWorkerConfigured = false;

/**
 * Idempotently configures the MapLibre GL JS v6 Web Worker URL to the locally served asset.
 */
export function ensureMapLibreWorkerConfigured(): void {
    if (isWorkerConfigured || typeof window === "undefined") {
        return;
    }
    setWorkerUrl(MAPLIBRE_WORKER_URL);
    isWorkerConfigured = true;
}
