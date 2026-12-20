import "server-only";

import {createHash, randomBytes} from "crypto";
import {distributedCache} from "@shared/cache/distributedCache";
import {UI_TEXT} from "@shared/config/locale";
import type {WikiEditorInfo} from "./types";
import {WikiServiceError} from "./wikiErrors";

const REDIS_RATE_PREFIX = "wiki:ratelimit:";
const EDIT_LIMIT_PER_MIN = 4;
const EDIT_LIMIT_PER_10MIN = 15;
const CREATE_LIMIT_PER_HOUR = 5;
const DISCUSSION_LIMIT_PER_MIN = 5;
const DISCUSSION_LIMIT_PER_10MIN = 25;

const MAX_LOCAL_RATE_BUCKETS = 5_000;
const localRateBuckets = new Map<string, { count: number; expiresAt: number }>();

let fallbackProcessSalt: string | null = null;
let warnedMissingSalt = false;

function resolveIpHashSalt(): string {
    const configured = process.env.WIKI_IP_SALT?.trim() || process.env.CRON_SECRET?.trim() || process.env.ADMIN_KEY?.trim();
    if (configured) return configured;

    if (process.env.NODE_ENV === "production") {
        if (!warnedMissingSalt) {
            warnedMissingSalt = true;
            console.warn(
                "[WikiRateLimit] WIKI_IP_SALT / CRON_SECRET / ADMIN_KEY is unset; using ephemeral process salt."
            );
        }
        if (!fallbackProcessSalt) {
            fallbackProcessSalt = randomBytes(32).toString("hex");
        }
        return fallbackProcessSalt;
    }

    return "wbus-wiki-dev-salt";
}

function pruneExpiredLocalRateBuckets(now: number): void {
    if (localRateBuckets.size < MAX_LOCAL_RATE_BUCKETS) return;
    for (const [key, bucket] of localRateBuckets) {
        if (bucket.expiresAt <= now) {
            localRateBuckets.delete(key);
        }
    }
    if (localRateBuckets.size >= MAX_LOCAL_RATE_BUCKETS) {
        const overflow = localRateBuckets.size - Math.floor(MAX_LOCAL_RATE_BUCKETS * 0.8);
        let removed = 0;
        for (const key of localRateBuckets.keys()) {
            localRateBuckets.delete(key);
            removed += 1;
            if (removed >= overflow) break;
        }
    }
}

export function hashEditorIp(rawIp: string): string {
    const salt = resolveIpHashSalt();
    return createHash("sha256").update(`${salt}:${rawIp}`).digest("hex").slice(0, 12);
}

export function resolveEditorInfo(rawNickname: string | undefined, rawIp: string): WikiEditorInfo {
    const editorId = hashEditorIp(rawIp || "anonymous");
    const trimmed = (rawNickname || "").trim().slice(0, 24);
    return {
        nickname: trimmed || `${UI_TEXT.WIKI.STORE_ERRORS.ANONYMOUS_NICKNAME_PREFIX}${editorId.slice(0, 4)}`,
        editorId,
    };
}

export function _clearLocalRateBucketsForTests(): void {
    localRateBuckets.clear();
}

export function _getLocalRateBucketCountForTests(): number {
    return localRateBuckets.size;
}

async function checkRateBucket(
    bucketKey: string,
    limit: number,
    windowSeconds: number
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
    const redisCount = await distributedCache.incrWithWindow(bucketKey, windowSeconds);
    if (redisCount !== null) {
        return {
            allowed: redisCount <= limit,
            retryAfterSeconds: redisCount <= limit ? 0 : windowSeconds,
        };
    }

    const now = Date.now();
    const existing = localRateBuckets.get(bucketKey);
    if (!existing || existing.expiresAt <= now) {
        if (!existing) {
            pruneExpiredLocalRateBuckets(now);
        }
        localRateBuckets.set(bucketKey, {
            count: 1,
            expiresAt: now + windowSeconds * 1000,
        });
        return {allowed: true, retryAfterSeconds: 0};
    }

    existing.count += 1;
    if (existing.count > limit) {
        return {
            allowed: false,
            retryAfterSeconds: Math.max(1, Math.ceil((existing.expiresAt - now) / 1000)),
        };
    }
    return {allowed: true, retryAfterSeconds: 0};
}

export async function enforceWikiRateLimit(
    editorId: string,
    action: "edit" | "create" | "revert" | "discussion"
): Promise<void> {
    if (action === "create") {
        const res = await checkRateBucket(
            `${REDIS_RATE_PREFIX}create:${editorId}`,
            CREATE_LIMIT_PER_HOUR,
            3600
        );
        if (!res.allowed) {
            throw new WikiServiceError(
                UI_TEXT.WIKI.STORE_ERRORS.RATE_LIMIT_CREATE,
                429,
                {retryAfter: res.retryAfterSeconds}
            );
        }
        return;
    }

    const perMinLimit = action === "discussion" ? DISCUSSION_LIMIT_PER_MIN : EDIT_LIMIT_PER_MIN;
    const per10MinLimit = action === "discussion" ? DISCUSSION_LIMIT_PER_10MIN : EDIT_LIMIT_PER_10MIN;
    const [minRes, tenMinRes] = await Promise.all([
        checkRateBucket(`${REDIS_RATE_PREFIX}${action}:1m:${editorId}`, perMinLimit, 60),
        checkRateBucket(`${REDIS_RATE_PREFIX}${action}:10m:${editorId}`, per10MinLimit, 600),
    ]);

    if (!minRes.allowed || !tenMinRes.allowed) {
        const retryAfter = Math.max(minRes.retryAfterSeconds, tenMinRes.retryAfterSeconds, 30);
        const msg =
            action === "discussion"
                ? UI_TEXT.WIKI.STORE_ERRORS.RATE_LIMIT_DISCUSSION
                : UI_TEXT.WIKI.STORE_ERRORS.RATE_LIMIT_EDIT;
        throw new WikiServiceError(msg, 429, {retryAfter});
    }
}
