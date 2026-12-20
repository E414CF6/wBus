import "server-only";

import {and, count, desc, eq, ilike, isNotNull, or} from "drizzle-orm";
import {isWikiAdminAuthorized} from "@shared/api/adminAuth";
import {distributedCache} from "@shared/cache/distributedCache";
import {UI_TEXT} from "@shared/config/locale";
import {
    getDb,
    isDatabaseConfigured,
    type WikiDatabase,
    wikiDiscussionThreads,
    type WikiPageRow,
    wikiPages,
    wikiRevisions,
} from "@shared/db";
import {computeWikiDelta, shouldStoreCheckpoint} from "./lib/wikiDelta";
import {computeWikiDiffStats, hasWikiContentChanged} from "./lib/wikiDiff";
import {extractWikiStructuredCounts} from "./lib/wikiMarkdown";
import {DEFAULT_WIKI_PIN_COLOR, isValidWikiSlug, normalizeWikiSlug} from "./schemas";
import type {
    WikiEditorInfo,
    WikiIndexData,
    WikiPageDocument,
    WikiPageSummary,
    WikiPinColor,
    WikiRecentChangeItem,
    WikiRevision,
    WikiRevisionMeta,
} from "./types";
import {WikiServiceError} from "./wikiErrors";
import {
    _resetWikiBootstrapForTests,
    ensureLegacyMigrated,
    migrateSingleSlugFromBlob,
} from "./wikiLegacyMigration";
import {enforceWikiRateLimit, hashEditorIp, resolveEditorInfo} from "./wikiRateLimit";
import {reconstructRevision, rowToDocument, rowToRevisionMeta} from "./wikiRevisionStore";
import {WikiPageDocumentSchema} from "./schemas";

export {
    _resetWikiBootstrapForTests,
    enforceWikiRateLimit,
    hashEditorIp,
    isWikiAdminAuthorized,
    resolveEditorInfo,
    WikiServiceError,
};

const REDIS_PAGE_PREFIX = "wiki:page:";
const REDIS_INDEX_PINS_KEY = "wiki:index:pins:v1";
const REDIS_INDEX_DEFAULT_KEY = "wiki:index:default:v1";
const REDIS_CACHE_TTL_SECONDS = 3600;
const REDIS_INDEX_TTL_SECONDS = 300;
const DEFAULT_LIST_LIMIT = 24;
const MAX_LIST_LIMIT = 100;

async function invalidateWikiIndexCaches(): Promise<void> {
    await Promise.all([
        distributedCache.del(REDIS_INDEX_PINS_KEY).catch(() => false),
        distributedCache.del(REDIS_INDEX_DEFAULT_KEY).catch(() => false),
    ]);
}

function escapeLikePattern(raw: string): string {
    return raw.replace(/[\\%_]/g, "\\$&");
}

function rowToSummary(row: WikiPageRow): WikiPageSummary {
    const hasCoords = typeof row.lat === "number" && typeof row.lng === "number";
    const structuredCounts = extractWikiStructuredCounts(row.markdownBody);
    return {
        slug: row.slug,
        title: row.slug,
        subtitle: row.subtitle,
        pinColor: row.pinColor ?? DEFAULT_WIKI_PIN_COLOR,
        ...(hasCoords ? {lat: row.lat as number, lng: row.lng as number} : {}),
        tags: row.tags ?? [],
        version: row.version,
        updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
        lastEditor: {
            nickname: row.lastEditorNickname,
            editorId: row.lastEditorId,
        },
        isProtected: row.isProtected,
        ...structuredCounts,
        pinned: row.pinned,
    };
}

export function requireDb(): WikiDatabase {
    if (!isDatabaseConfigured()) {
        throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.DB_NOT_CONFIGURED, 503);
    }
    return getDb();
}

function isPgUniqueViolation(err: unknown): boolean {
    return Boolean(
        err &&
        typeof err === "object" &&
        "code" in err &&
        (err as { code?: unknown }).code === "23505"
    );
}

function resolveCanonicalSlug(rawSlug: string): string {
    return rawSlug.trim();
}

export async function getWikiPage(slug: string): Promise<WikiPageDocument | null> {
    const normalized = resolveCanonicalSlug(slug);
    if (!isValidWikiSlug(normalized)) return null;

    const cached = await distributedCache.get<WikiPageDocument>(
        `${REDIS_PAGE_PREFIX}${normalized}`,
        450
    );
    if (cached) {
        const parsed = WikiPageDocumentSchema.safeParse(cached);
        if (parsed.success) return parsed.data;
    }

    if (!isDatabaseConfigured()) {
        return null;
    }

    const db = getDb();
    await ensureLegacyMigrated(db);

    const rows = await db
        .select()
        .from(wikiPages)
        .where(eq(wikiPages.slug, normalized))
        .limit(1);

    let doc: WikiPageDocument | null = rows[0] ? rowToDocument(rows[0]) : null;
    if (!doc) {
        doc = await migrateSingleSlugFromBlob(db, normalized);
    }

    if (doc) {
        void distributedCache
            .set(`${REDIS_PAGE_PREFIX}${normalized}`, doc, REDIS_CACHE_TTL_SECONDS)
            .catch(() => false);
    }

    return doc;
}

export async function listWikiPages(filters?: {
    pinsOnly?: boolean;
    query?: string;
    limit?: number;
    offset?: number;
}): Promise<WikiIndexData> {
    if (!isDatabaseConfigured()) {
        return {
            updatedAt: new Date().toISOString(),
            pages: [],
            recentChanges: [],
            totalCount: 0,
            hasMore: false,
        };
    }

    const q = filters?.query?.trim();
    const offset = Math.max(0, filters?.offset ?? 0);
    const limit = Math.min(MAX_LIST_LIMIT, Math.max(1, filters?.limit ?? DEFAULT_LIST_LIMIT));
    const pinsOnly = Boolean(filters?.pinsOnly);

    const indexCacheKey =
        !q && offset === 0
            ? pinsOnly && limit === MAX_LIST_LIMIT
                ? REDIS_INDEX_PINS_KEY
                : !pinsOnly && limit === DEFAULT_LIST_LIMIT
                    ? REDIS_INDEX_DEFAULT_KEY
                    : null
            : null;

    if (indexCacheKey) {
        const cachedIndex = await distributedCache.get<WikiIndexData>(indexCacheKey, 350).catch(() => null);
        if (cachedIndex && Array.isArray(cachedIndex.pages)) {
            return cachedIndex;
        }
    }

    const db = getDb();
    await ensureLegacyMigrated(db);

    const conditions = [];
    if (pinsOnly) {
        conditions.push(isNotNull(wikiPages.lat), isNotNull(wikiPages.lng));
    }

    if (q) {
        const pattern = `%${escapeLikePattern(q)}%`;
        conditions.push(
            or(
                ilike(wikiPages.slug, pattern),
                ilike(wikiPages.subtitle, pattern),
                ilike(wikiPages.tagsText, pattern),
                ilike(wikiPages.markdownBody, pattern)
            )
        );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const includeRecentChanges = !pinsOnly && !q && offset === 0;

    const [pageRows, totalRows, recentRows] = await Promise.all([
        db
            .select()
            .from(wikiPages)
            .where(whereClause)
            .orderBy(desc(wikiPages.pinned), desc(wikiPages.updatedAt))
            .limit(limit)
            .offset(offset),
        db
            .select({total: count()})
            .from(wikiPages)
            .where(whereClause),
        includeRecentChanges
            ? db
                .select({
                    slug: wikiRevisions.slug,
                    pinColor: wikiPages.pinColor,
                    version: wikiRevisions.version,
                    summary: wikiRevisions.summary,
                    editorNickname: wikiRevisions.editorNickname,
                    editorId: wikiRevisions.editorId,
                    diffStats: wikiRevisions.diffStats,
                    createdAt: wikiRevisions.createdAt,
                })
                .from(wikiRevisions)
                .innerJoin(wikiPages, eq(wikiRevisions.slug, wikiPages.slug))
                .orderBy(desc(wikiRevisions.createdAt))
                .limit(30)
            : Promise.resolve([]),
    ]);

    const totalCount = Number(totalRows[0]?.total ?? 0);
    const pages = pageRows.map(rowToSummary);

    const recentChanges: WikiRecentChangeItem[] = recentRows.map((r) => ({
        slug: r.slug,
        title: r.slug,
        pinColor: r.pinColor ?? DEFAULT_WIKI_PIN_COLOR,
        version: r.version,
        summary: r.summary,
        editor: {
            nickname: r.editorNickname,
            editorId: r.editorId,
        },
        createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
        diffStats: r.diffStats,
    }));

    const result: WikiIndexData = {
        updatedAt: pageRows[0]?.updatedAt
            ? pageRows[0].updatedAt instanceof Date
                ? pageRows[0].updatedAt.toISOString()
                : String(pageRows[0].updatedAt)
            : new Date().toISOString(),
        pages,
        recentChanges,
        totalCount,
        hasMore: offset + pages.length < totalCount,
    };

    if (indexCacheKey) {
        void distributedCache.set(indexCacheKey, result, REDIS_INDEX_TTL_SECONDS).catch(() => false);
    }

    return result;
}

export async function createWikiPage(input: {
    slug: string;
    title: string;
    subtitle: string;
    pinColor?: WikiPinColor;
    lat?: number;
    lng?: number;
    tags: string[];
    markdownBody: string;
    summary: string;
    editor: WikiEditorInfo;
}): Promise<WikiPageDocument> {
    const canonicalTitle = normalizeWikiSlug(input.title);
    const slug = canonicalTitle || normalizeWikiSlug(input.slug);
    if (!isValidWikiSlug(slug)) {
        throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.INVALID_SLUG, 400);
    }
    const title = slug;

    const db = requireDb();
    const now = new Date();
    const nowIso = now.toISOString();
    const dedupedTags = Array.from(new Set(input.tags));
    const hasCoords = typeof input.lat === "number" && typeof input.lng === "number";
    const pinColor = input.pinColor ?? DEFAULT_WIKI_PIN_COLOR;

    const doc: WikiPageDocument = {
        slug,
        title,
        subtitle: input.subtitle,
        pinColor,
        ...(hasCoords ? {lat: input.lat, lng: input.lng} : {}),
        tags: dedupedTags,
        version: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
        lastEditor: input.editor,
        isProtected: false,
        markdownBody: input.markdownBody,
    };

    const diffStats = computeWikiDiffStats(null, doc);
    const summary = input.summary.trim() || UI_TEXT.WIKI.STORE_ERRORS.CREATE_SUMMARY;

    try {
        await db.transaction(async (tx) => {
            await tx.insert(wikiPages).values({
                slug,
                subtitle: doc.subtitle,
                pinColor: doc.pinColor,
                lat: doc.lat ?? null,
                lng: doc.lng ?? null,
                tags: dedupedTags,
                tagsText: dedupedTags.join(" "),
                version: 1,
                isProtected: false,
                pinned: false,
                lastEditorNickname: input.editor.nickname,
                lastEditorId: input.editor.editorId,
                markdownBody: doc.markdownBody,
                createdAt: now,
                updatedAt: now,
            });

            await tx.insert(wikiRevisions).values({
                slug,
                version: 1,
                baseVersion: 0,
                summary,
                editorNickname: input.editor.nickname,
                editorId: input.editor.editorId,
                diffStats,
                isCheckpoint: true,
                snapshot: doc,
                delta: null,
                createdAt: now,
            });
        });
    } catch (err) {
        if (isPgUniqueViolation(err)) {
            throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.SLUG_EXISTS, 409);
        }
        throw err;
    }

    await Promise.all([
        distributedCache
            .set(`${REDIS_PAGE_PREFIX}${slug}`, doc, REDIS_CACHE_TTL_SECONDS)
            .catch(() => false),
        invalidateWikiIndexCaches(),
    ]);

    return doc;
}

export async function saveWikiPageEdit(input: {
    slug: string;
    baseVersion: number;
    title: string;
    subtitle: string;
    pinColor?: WikiPinColor;
    lat?: number;
    lng?: number;
    tags: string[];
    markdownBody: string;
    summary: string;
    editor: WikiEditorInfo;
    isAdmin?: boolean;
}): Promise<{ document: WikiPageDocument; revision: WikiRevision }> {
    const slug = resolveCanonicalSlug(input.slug);
    if (!isValidWikiSlug(slug)) {
        throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.INVALID_SLUG, 400);
    }

    const nextSlug = normalizeWikiSlug(input.title);
    if (!isValidWikiSlug(nextSlug)) {
        throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.INVALID_TITLE_SLUG, 400);
    }

    const db = requireDb();

    // Ensure seed or legacy Blob doc exists in DB before opening row lock TX
    await getWikiPage(slug);

    const result = await db.transaction(async (tx) => {
        const lockedRows = await tx
            .select()
            .from(wikiPages)
            .where(eq(wikiPages.slug, slug))
            .for("update");

        if (!lockedRows[0]) {
            throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.EDIT_NOT_FOUND, 404);
        }

        const currentRow = lockedRows[0];
        const current = rowToDocument(currentRow);

        if (current.isProtected && !input.isAdmin) {
            throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.PROTECTED_EDIT, 403);
        }

        if (input.baseVersion !== current.version) {
            throw new WikiServiceError(
                UI_TEXT.WIKI.STORE_ERRORS.VERSION_CONFLICT_EDIT(current.version, input.baseVersion),
                409,
                {currentVersion: current.version, latestDocument: current}
            );
        }

        const slugChanged = nextSlug !== slug;
        if (slugChanged) {
            const existingTarget = await tx
                .select({slug: wikiPages.slug})
                .from(wikiPages)
                .where(eq(wikiPages.slug, nextSlug))
                .limit(1);
            if (existingTarget.length > 0) {
                throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.DUPLICATE_TITLE_SLUG, 409);
            }
        }

        const now = new Date();
        const nowIso = now.toISOString();
        const nextVersion = current.version + 1;
        const dedupedTags = Array.from(new Set(input.tags));

        const hasCoords = typeof input.lat === "number" && typeof input.lng === "number";
        const nextDoc: WikiPageDocument = {
            ...current,
            slug: nextSlug,
            title: nextSlug,
            subtitle: input.subtitle,
            pinColor: input.pinColor ?? current.pinColor ?? DEFAULT_WIKI_PIN_COLOR,
            ...(hasCoords ? {lat: input.lat, lng: input.lng} : {lat: undefined, lng: undefined}),
            tags: dedupedTags,
            version: nextVersion,
            updatedAt: nowIso,
            lastEditor: input.editor,
            markdownBody: input.markdownBody,
        };

        if (!hasWikiContentChanged(current, nextDoc)) {
            throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.NO_CHANGES, 400);
        }

        const diffStats = computeWikiDiffStats(current, nextDoc);
        const summary =
            input.summary.trim() ||
            diffStats.structuredChanges.join(", ") ||
            UI_TEXT.WIKI.STORE_ERRORS.EDIT_DEFAULT_SUMMARY;

        let savedRow: WikiPageRow;
        if (slugChanged) {
            const insertedRows = await tx
                .insert(wikiPages)
                .values({
                    slug: nextSlug,
                    subtitle: nextDoc.subtitle,
                    pinColor: nextDoc.pinColor,
                    lat: nextDoc.lat ?? null,
                    lng: nextDoc.lng ?? null,
                    tags: dedupedTags,
                    tagsText: dedupedTags.join(" "),
                    version: nextVersion,
                    isProtected: Boolean(currentRow.isProtected),
                    pinned: Boolean(currentRow.pinned),
                    lastEditorNickname: input.editor.nickname,
                    lastEditorId: input.editor.editorId,
                    markdownBody: nextDoc.markdownBody,
                    createdAt: currentRow.createdAt,
                    updatedAt: now,
                })
                .returning();

            if (!insertedRows[0]) {
                throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.RENAME_ERROR, 500);
            }

            await tx
                .update(wikiRevisions)
                .set({slug: nextSlug})
                .where(eq(wikiRevisions.slug, slug));

            await tx
                .update(wikiDiscussionThreads)
                .set({slug: nextSlug})
                .where(eq(wikiDiscussionThreads.slug, slug));

            await tx.delete(wikiPages).where(eq(wikiPages.slug, slug));
            savedRow = insertedRows[0];
        } else {
            const updatedRows = await tx
                .update(wikiPages)
                .set({
                    subtitle: nextDoc.subtitle,
                    pinColor: nextDoc.pinColor,
                    lat: nextDoc.lat ?? null,
                    lng: nextDoc.lng ?? null,
                    tags: dedupedTags,
                    tagsText: dedupedTags.join(" "),
                    version: nextVersion,
                    lastEditorNickname: input.editor.nickname,
                    lastEditorId: input.editor.editorId,
                    markdownBody: nextDoc.markdownBody,
                    updatedAt: now,
                })
                .where(and(eq(wikiPages.slug, slug), eq(wikiPages.version, current.version)))
                .returning();

            if (!updatedRows[0]) {
                throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.CONCURRENT_CONFLICT, 409);
            }
            savedRow = updatedRows[0];
        }

        const isCheckpoint = shouldStoreCheckpoint(nextVersion);
        const delta = isCheckpoint ? null : computeWikiDelta(current, nextDoc);

        await tx.insert(wikiRevisions).values({
            slug: nextSlug,
            version: nextVersion,
            baseVersion: current.version,
            summary,
            editorNickname: input.editor.nickname,
            editorId: input.editor.editorId,
            diffStats,
            isCheckpoint,
            snapshot: isCheckpoint ? nextDoc : null,
            delta,
            createdAt: now,
        });

        const revision: WikiRevision = {
            slug: nextSlug,
            version: nextVersion,
            baseVersion: current.version,
            summary,
            editor: input.editor,
            createdAt: nowIso,
            diffStats,
            snapshot: nextDoc,
        };

        return {document: rowToDocument(savedRow), revision};
    });

    await Promise.all([
        result.document.slug !== slug
            ? distributedCache.del(`${REDIS_PAGE_PREFIX}${slug}`).catch(() => false)
            : Promise.resolve(false),
        distributedCache
            .set(`${REDIS_PAGE_PREFIX}${result.document.slug}`, result.document, REDIS_CACHE_TTL_SECONDS)
            .catch(() => false),
        invalidateWikiIndexCaches(),
    ]);

    return result;
}

export async function getWikiRevisionList(slug: string): Promise<WikiRevisionMeta[]> {
    const normalized = resolveCanonicalSlug(slug);
    if (!isValidWikiSlug(normalized)) return [];

    const page = await getWikiPage(normalized);
    if (!page) return [];

    if (!isDatabaseConfigured()) {
        return [
            {
                slug: page.slug,
                version: page.version,
                baseVersion: 0,
                summary: UI_TEXT.WIKI.STORE_ERRORS.INITIAL_SUMMARY,
                editor: page.lastEditor,
                createdAt: page.updatedAt,
                diffStats: computeWikiDiffStats(null, page),
            },
        ];
    }

    const db = getDb();
    const rows = await db
        .select()
        .from(wikiRevisions)
        .where(eq(wikiRevisions.slug, page.slug))
        .orderBy(desc(wikiRevisions.version));

    return rows.map(rowToRevisionMeta);
}

export async function getWikiRevision(slug: string, version: number): Promise<WikiRevision | null> {
    const normalized = resolveCanonicalSlug(slug);
    if (!isValidWikiSlug(normalized) || version < 1) return null;

    if (!isDatabaseConfigured()) {
        return null;
    }

    const db = getDb();
    const page = await getWikiPage(normalized);
    const targetSlug = page?.slug ?? normalized;
    return reconstructRevision(db, targetSlug, version, page?.isProtected);
}

export async function revertWikiPage(input: {
    slug: string;
    targetVersion: number;
    baseVersion: number;
    editor: WikiEditorInfo;
    summary?: string;
    isAdmin?: boolean;
}): Promise<{ document: WikiPageDocument; revision: WikiRevision }> {
    const slug = resolveCanonicalSlug(input.slug);
    if (!isValidWikiSlug(slug)) {
        throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.INVALID_SLUG, 400);
    }

    const db = requireDb();
    await getWikiPage(slug);

    const result = await db.transaction(async (tx) => {
        const lockedRows = await tx
            .select()
            .from(wikiPages)
            .where(eq(wikiPages.slug, slug))
            .for("update");

        if (!lockedRows[0]) {
            throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.NOT_FOUND, 404);
        }

        const current = rowToDocument(lockedRows[0]);

        if (current.isProtected && !input.isAdmin) {
            throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.PROTECTED_REVERT, 403);
        }

        if (input.baseVersion !== current.version) {
            throw new WikiServiceError(
                UI_TEXT.WIKI.STORE_ERRORS.VERSION_CONFLICT_REVERT(current.version),
                409,
                {currentVersion: current.version, latestDocument: current}
            );
        }

        const targetRevision = await reconstructRevision(
            tx,
            slug,
            input.targetVersion,
            current.isProtected
        );
        if (!targetRevision) {
            throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.REVISION_NOT_FOUND(input.targetVersion), 404);
        }

        const now = new Date();
        const nowIso = now.toISOString();
        const nextVersion = current.version + 1;
        const restored = targetRevision.snapshot;

        const nextDoc: WikiPageDocument = {
            ...restored,
            slug: current.slug,
            title: current.title,
            createdAt: current.createdAt,
            isProtected: current.isProtected,
            version: nextVersion,
            updatedAt: nowIso,
            lastEditor: input.editor,
        };

        if (!hasWikiContentChanged(current, nextDoc)) {
            throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.SAME_CONTENT_REVERT, 400);
        }

        const diffStats = computeWikiDiffStats(current, nextDoc);
        const summary =
            input.summary?.trim() || UI_TEXT.WIKI.STORE_ERRORS.REVERT_SUMMARY_FORMAT(input.targetVersion);

        const updatedRows = await tx
            .update(wikiPages)
            .set({
                subtitle: nextDoc.subtitle,
                pinColor: nextDoc.pinColor ?? DEFAULT_WIKI_PIN_COLOR,
                lat: nextDoc.lat ?? null,
                lng: nextDoc.lng ?? null,
                tags: nextDoc.tags,
                tagsText: nextDoc.tags.join(" "),
                version: nextVersion,
                lastEditorNickname: input.editor.nickname,
                lastEditorId: input.editor.editorId,
                markdownBody: nextDoc.markdownBody,
                updatedAt: now,
            })
            .where(and(eq(wikiPages.slug, slug), eq(wikiPages.version, current.version)))
            .returning();

        if (!updatedRows[0]) {
            throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.CONCURRENT_CONFLICT, 409);
        }

        await tx.insert(wikiRevisions).values({
            slug,
            version: nextVersion,
            baseVersion: current.version,
            summary,
            editorNickname: input.editor.nickname,
            editorId: input.editor.editorId,
            diffStats,
            isCheckpoint: true,
            snapshot: nextDoc,
            delta: null,
            createdAt: now,
        });

        const revision: WikiRevision = {
            slug,
            version: nextVersion,
            baseVersion: current.version,
            summary,
            editor: input.editor,
            createdAt: nowIso,
            diffStats,
            snapshot: nextDoc,
        };

        return {document: rowToDocument(updatedRows[0]), revision};
    });

    await Promise.all([
        distributedCache
            .set(`${REDIS_PAGE_PREFIX}${slug}`, result.document, REDIS_CACHE_TTL_SECONDS)
            .catch(() => false),
        invalidateWikiIndexCaches(),
    ]);

    return result;
}

export async function setWikiPageProtection(
    slug: string,
    isProtected: boolean
): Promise<WikiPageDocument> {
    const normalized = resolveCanonicalSlug(slug);
    const db = requireDb();
    await getWikiPage(normalized);

    const updatedRows = await db
        .update(wikiPages)
        .set({isProtected})
        .where(eq(wikiPages.slug, normalized))
        .returning();

    if (!updatedRows[0]) {
        throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.NOT_FOUND, 404);
    }

    const updated = rowToDocument(updatedRows[0]);
    await Promise.all([
        distributedCache
            .set(`${REDIS_PAGE_PREFIX}${normalized}`, updated, REDIS_CACHE_TTL_SECONDS)
            .catch(() => false),
        invalidateWikiIndexCaches(),
    ]);

    return updated;
}

export async function updateWikiPinMeta(input: {
    slug: string;
    baseVersion: number;
    lat?: number;
    lng?: number;
    pinColor?: WikiPinColor;
    editor: WikiEditorInfo;
    summary?: string;
    isAdmin?: boolean;
}): Promise<{ document: WikiPageDocument; revision: WikiRevision }> {
    const slug = resolveCanonicalSlug(input.slug);
    if (!isValidWikiSlug(slug)) {
        throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.INVALID_SLUG, 400);
    }

    const db = requireDb();
    await getWikiPage(slug);

    const result = await db.transaction(async (tx) => {
        const lockedRows = await tx
            .select()
            .from(wikiPages)
            .where(eq(wikiPages.slug, slug))
            .for("update");

        if (!lockedRows[0]) {
            throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.PIN_NOT_FOUND, 404);
        }

        const current = rowToDocument(lockedRows[0]);
        if (current.isProtected && !input.isAdmin) {
            throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.PROTECTED_PIN, 403);
        }

        if (input.baseVersion !== current.version) {
            throw new WikiServiceError(
                UI_TEXT.WIKI.STORE_ERRORS.VERSION_CONFLICT_EDIT(current.version, input.baseVersion),
                409,
                {currentVersion: current.version, latestDocument: current}
            );
        }

        const hasCoords = typeof input.lat === "number" && typeof input.lng === "number";
        const now = new Date();
        const nowIso = now.toISOString();
        const nextVersion = current.version + 1;

        const nextDoc: WikiPageDocument = {
            ...current,
            pinColor: input.pinColor ?? current.pinColor ?? DEFAULT_WIKI_PIN_COLOR,
            ...(hasCoords ? {lat: input.lat, lng: input.lng} : {}),
            version: nextVersion,
            updatedAt: nowIso,
            lastEditor: input.editor,
        };

        if (!hasWikiContentChanged(current, nextDoc)) {
            throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.NO_CHANGES, 400);
        }

        const diffStats = computeWikiDiffStats(current, nextDoc);
        const summary =
            input.summary?.trim() ||
            diffStats.structuredChanges.join(", ") ||
            UI_TEXT.WIKI.STORE_ERRORS.PIN_DEFAULT_SUMMARY;

        const updatedRows = await tx
            .update(wikiPages)
            .set({
                pinColor: nextDoc.pinColor,
                lat: nextDoc.lat ?? null,
                lng: nextDoc.lng ?? null,
                version: nextVersion,
                lastEditorNickname: input.editor.nickname,
                lastEditorId: input.editor.editorId,
                updatedAt: now,
            })
            .where(and(eq(wikiPages.slug, slug), eq(wikiPages.version, current.version)))
            .returning();

        if (!updatedRows[0]) {
            throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.CONCURRENT_CONFLICT, 409);
        }

        const isCheckpoint = shouldStoreCheckpoint(nextVersion);
        const delta = isCheckpoint ? null : computeWikiDelta(current, nextDoc);

        await tx.insert(wikiRevisions).values({
            slug,
            version: nextVersion,
            baseVersion: current.version,
            summary,
            editorNickname: input.editor.nickname,
            editorId: input.editor.editorId,
            diffStats,
            isCheckpoint,
            snapshot: isCheckpoint ? nextDoc : null,
            delta,
            createdAt: now,
        });

        const revision: WikiRevision = {
            slug,
            version: nextVersion,
            baseVersion: current.version,
            summary,
            editor: input.editor,
            createdAt: nowIso,
            diffStats,
            snapshot: nextDoc,
        };

        return {document: rowToDocument(updatedRows[0]), revision};
    });

    await Promise.all([
        distributedCache
            .set(`${REDIS_PAGE_PREFIX}${slug}`, result.document, REDIS_CACHE_TTL_SECONDS)
            .catch(() => false),
        invalidateWikiIndexCaches(),
    ]);

    return result;
}

export async function deleteWikiPage(slug: string): Promise<void> {
    const normalized = resolveCanonicalSlug(slug);
    const db = requireDb();

    const existing = await db
        .select({pinned: wikiPages.pinned})
        .from(wikiPages)
        .where(eq(wikiPages.slug, normalized))
        .limit(1);

    if (!existing[0]) {
        throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.NOT_FOUND, 404);
    }

    if (existing[0].pinned) {
        throw new WikiServiceError(UI_TEXT.WIKI.STORE_ERRORS.PINNED_DELETE_FORBIDDEN, 400);
    }

    await db.delete(wikiPages).where(eq(wikiPages.slug, normalized));
    await Promise.all([
        distributedCache.del(`${REDIS_PAGE_PREFIX}${normalized}`).catch(() => false),
        invalidateWikiIndexCaches(),
    ]);
}
