import fs from "node:fs";
import path from "node:path";
import {describe, expect, it} from "vitest";

describe("MapLibre Web Worker sync", () => {
    it("matches the installed maplibre-gl worker bundle to prevent struct layout mismatches", () => {
        const root = process.cwd();
        const publicWorkerPath = path.join(root, "public", "workers", "maplibre-gl-worker.mjs");
        const installedWorkerPath = path.join(root, "node_modules", "maplibre-gl", "dist", "maplibre-gl-worker.mjs");

        const publicHeader = fs.readFileSync(publicWorkerPath, "utf8").slice(0, 240);
        const installedHeader = fs.readFileSync(installedWorkerPath, "utf8").slice(0, 240);

        expect(publicHeader).toBe(installedHeader);
    });
});
