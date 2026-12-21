import "server-only";

import {get as blobGet, head as blobHead, put as blobPut} from "@vercel/blob";
import fsp from "fs/promises";
import path from "path";

/**
 * Durable Artifact Store Adapter
 *
 * Persists semi-static JSON artifacts (`schedule.json`, `routes/{cityCode}/{routeId}.json`)
 * across Vercel serverless cold starts via `@vercel/blob` when configured,
 * with TTL-bounded async `/tmp` container cache, `public/` fallback, and in-flight read coalescing.
 */

const DEFAULT_TMP_MAX_AGE_MS = 5 * 60 * 1000; // 5 minutes before re-validating against Vercel Blob

const inflightArtifactReads = new Map<string, Promise<{ data: unknown; source: "tmp" | "public" | "blob" } | null>>();

function isBlobConfigured(): boolean {
    return Boolean(
        process.env.BLOB_READ_WRITE_TOKEN?.trim() ||
        (process.env.BLOB_STORE_ID?.trim() && process.env.VERCEL_OIDC_TOKEN?.trim())
    );
}

function getBlobAccessMode(): "public" | "private" {
    return process.env.BLOB_ACCESS === "public" ? "public" : "private";
}

function sanitizeArtifactKey(relativeKey: string): string {
    const clean = relativeKey.replace(/\\/g, "/").replace(/^\/+/, "");
    if (!clean || clean.includes("\0") || clean.split("/").some((segment) => segment === ".." || segment === "")) {
        throw new Error(`Invalid artifact key: ${relativeKey}`);
    }
    return clean;
}

function resolveSafePath(baseDir: string, cleanKey: string): string {
    const resolvedBase = path.resolve(baseDir);
    const resolvedTarget = path.resolve(resolvedBase, cleanKey);
    if (!resolvedTarget.startsWith(`${resolvedBase}${path.sep}`)) {
        throw new Error(`Artifact key escapes base directory: ${cleanKey}`);
    }
    return resolvedTarget;
}

function resolveFsCandidates(relativeKey: string): [string, string] {
    const clean = sanitizeArtifactKey(relativeKey);
    return [
        resolveSafePath("/tmp", clean),
        resolveSafePath(path.join(process.cwd(), "public"), clean),
    ];
}

export interface ArtifactStoreStatus {
    configured: boolean;
    backend: "vercel-blob" | "filesystem";
    access: "public" | "private";
}

export interface ArtifactGetOptions {
    /** Max age for ephemeral /tmp cache before checking Vercel Blob (default: 5 min when Blob is configured) */
    tmpMaxAgeMs?: number;
    /** Skip /tmp read and fetch directly from Blob/public */
    bypassTmp?: boolean;
}

async function readJsonFromTmp(
    tmpPath: string,
    blobConfigured: boolean,
    tmpMaxAgeMs: number
): Promise<{ fresh: unknown | null; stale: unknown | null }> {
    try {
        const stats = await fsp.stat(/*turbopackIgnore: true*/ tmpPath);
        const ageMs = Date.now() - stats.mtimeMs;
        const content = await fsp.readFile(/*turbopackIgnore: true*/ tmpPath, "utf-8");
        const parsed = JSON.parse(content);
        if (!blobConfigured || ageMs <= tmpMaxAgeMs) {
            return {fresh: parsed, stale: null};
        }
        return {fresh: null, stale: parsed};
    } catch {
        return {fresh: null, stale: null};
    }
}

async function writeFileAtomic(targetPath: string, serialized: string): Promise<void> {
    const dir = path.dirname(targetPath);
    await fsp.mkdir(dir, {recursive: true});
    const tempPath = `${targetPath}.${process.pid}.${Math.random().toString(36).slice(2, 10)}.tmp`;
    try {
        await fsp.writeFile(/*turbopackIgnore: true*/ tempPath, serialized, "utf-8");
        await fsp.rename(/*turbopackIgnore: true*/ tempPath, targetPath);
    } catch (err) {
        await fsp.unlink(/*turbopackIgnore: true*/ tempPath).catch(() => undefined);
        throw err;
    }
}

async function readJsonFileAsync<T>(filePath: string): Promise<T | null> {
    try {
        const content = await fsp.readFile(/*turbopackIgnore: true*/ filePath, "utf-8");
        return JSON.parse(content) as T;
    } catch {
        return null;
    }
}

async function executeGetJson<T>(
    cleanKey: string,
    options?: ArtifactGetOptions
): Promise<{ data: T; source: "tmp" | "public" | "blob" } | null> {
    const blobConfigured = isBlobConfigured();
    const tmpMaxAgeMs = options?.tmpMaxAgeMs ?? DEFAULT_TMP_MAX_AGE_MS;

    // 1. Check ephemeral /tmp container cache first (bounded by tmpMaxAgeMs when Blob is active)
    const tmpPath = resolveSafePath("/tmp", cleanKey);
    let staleTmpData: T | null = null;
    if (!options?.bypassTmp) {
        const tmpRes = await readJsonFromTmp(tmpPath, blobConfigured, tmpMaxAgeMs);
        if (tmpRes.fresh !== null) {
            return {data: tmpRes.fresh as T, source: "tmp"};
        }
        if (tmpRes.stale !== null) {
            staleTmpData = tmpRes.stale as T;
        }
    }

    // 2. Check Vercel Blob if configured
    if (blobConfigured) {
        const access = getBlobAccessMode();
        try {
            const res = await blobGet(cleanKey, {access});
            if (res && res.statusCode === 200 && res.stream) {
                const text = await new Response(res.stream).text();
                const parsed = JSON.parse(text) as T;
                // Warm /tmp atomically and refresh mtime asynchronously for subsequent requests on the same container
                void writeFileAtomic(tmpPath, text).catch(() => undefined);
                return {data: parsed, source: "blob"};
            }
        } catch {
            // Blob missing or transient failure: fall back to expired /tmp if present, then bundled public/ asset
            if (staleTmpData !== null) {
                return {data: staleTmpData, source: "tmp"};
            }
        }
    }

    // 3. Check bundled public/ filesystem asset
    const publicPath = resolveSafePath(path.join(process.cwd(), "public"), cleanKey);
    const publicData = await readJsonFileAsync<T>(publicPath);
    if (publicData !== null) {
        return {data: publicData, source: "public"};
    }

    if (staleTmpData !== null) {
        return {data: staleTmpData, source: "tmp"};
    }

    return null;
}

export const artifactStore = {
    getStatus(): ArtifactStoreStatus {
        const configured = isBlobConfigured();
        return {
            configured,
            backend: configured ? "vercel-blob" : "filesystem",
            access: getBlobAccessMode(),
        };
    },

    async checkHealth(): Promise<{ ok: boolean; latencyMs: number; backend: "vercel-blob" | "filesystem" }> {
        const start = Date.now();
        if (!isBlobConfigured()) {
            return {ok: true, latencyMs: Date.now() - start, backend: "filesystem"};
        }

        try {
            await blobHead("schedule.json");
            return {ok: true, latencyMs: Date.now() - start, backend: "vercel-blob"};
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            // BlobNotFoundError still confirms Blob API connectivity & auth succeeded
            const isNotFound = /not\s*found|404/i.test(msg);
            return {ok: isNotFound, latencyMs: Date.now() - start, backend: "vercel-blob"};
        }
    },

    async getJson<T>(
        relativeKey: string,
        options?: ArtifactGetOptions
    ): Promise<{ data: T; source: "tmp" | "public" | "blob" } | null> {
        const cleanKey = sanitizeArtifactKey(relativeKey);
        const inflightKey = `${cleanKey}:${options?.bypassTmp ? "1" : "0"}:${options?.tmpMaxAgeMs ?? DEFAULT_TMP_MAX_AGE_MS}`;

        const existing = inflightArtifactReads.get(inflightKey);
        if (existing) {
            return existing as Promise<{ data: T; source: "tmp" | "public" | "blob" } | null>;
        }

        const promise = executeGetJson<T>(cleanKey, options).finally(() => {
            inflightArtifactReads.delete(inflightKey);
        });
        inflightArtifactReads.set(inflightKey, promise);
        return promise;
    },

    async putJson<T>(
        relativeKey: string,
        value: T,
        options?: { pretty?: boolean; skipPublicWrite?: boolean; strict?: boolean }
    ): Promise<void> {
        const cleanKey = sanitizeArtifactKey(relativeKey);
        const usePretty = options?.pretty ?? false;
        const serialized = usePretty ? JSON.stringify(value, null, 2) : JSON.stringify(value);
        const [tmpPath, publicPath] = resolveFsCandidates(cleanKey);

        // 1. Write /tmp container cache atomically & asynchronously
        const tmpWritePromise = writeFileAtomic(tmpPath, serialized).catch(() => undefined);

        // 2. Persist to Vercel Blob if configured
        let blobPromise: Promise<void> = Promise.resolve();
        if (isBlobConfigured()) {
            const access = getBlobAccessMode();
            blobPromise = blobPut(cleanKey, serialized, {
                access,
                allowOverwrite: true,
                addRandomSuffix: false,
                contentType: "application/json; charset=utf-8",
            })
                .then(() => undefined)
                .catch((err) => {
                    console.warn(`[ArtifactStore] Blob PUT failed for '${cleanKey}':`, err instanceof Error ? err.message : err);
                    if (options?.strict) {
                        throw err;
                    }
                });
        } else if (options?.strict) {
            throw new Error(`Blob store is not configured for strict write '${cleanKey}'`);
        }

        // 3. Persist to local public/ directory only when running locally (non-serverless)
        const publicWritePromise =
            !options?.skipPublicWrite && !process.env.VERCEL && !process.env.AWS_LAMBDA_FUNCTION_NAME
                ? writeFileAtomic(publicPath, serialized).catch(() => undefined)
                : Promise.resolve();

        await Promise.all([tmpWritePromise, blobPromise, publicWritePromise]);
    },
};
