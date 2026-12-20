import "server-only";

import {eq} from "drizzle-orm";
import {artifactStore} from "@shared/cache/artifactStore";
import {distributedCache} from "@shared/cache/distributedCache";
import {UI_TEXT} from "@shared/config/locale";
import {type WikiDatabase, wikiPages, wikiRevisions} from "@shared/db";
import {computeWikiDelta, shouldStoreCheckpoint} from "./lib/wikiDelta";
import {computeWikiDiffStats} from "./lib/wikiDiff";
import {mergeStructuredBlocksIntoMarkdown} from "./lib/wikiMarkdown";
import {DEFAULT_WIKI_PIN_COLOR, WikiPageDocumentSchema} from "./schemas";
import type {
    WikiBoardingStop,
    WikiIndexData,
    WikiLinkedRoute,
    WikiPageDocument,
    WikiRevision,
    WikiRevisionMeta,
    WikiShuttleBlock,
} from "./types";
import {rowToDocument} from "./wikiRevisionStore";

const REDIS_MIGRATED_KEY = "wiki:migrated:v1";
const BLOB_PAGE_PREFIX = "wiki/pages";
const BLOB_REVISION_PREFIX = "wiki/revisions";
const BLOB_INDEX_KEY = "wiki/index.json";

let bootstrapPromise: Promise<void> | null = null;

export function _resetWikiBootstrapForTests(): void {
    bootstrapPromise = null;
}

type LegacyBlobDocument = WikiPageDocument & {
    linkedRoutes?: WikiLinkedRoute[];
    shuttle?: WikiShuttleBlock | null;
    boardingStops?: WikiBoardingStop[];
};

function normalizeBlobDocument(raw: LegacyBlobDocument): WikiPageDocument {
    return {
        ...raw,
        markdownBody: mergeStructuredBlocksIntoMarkdown(raw.markdownBody, {
            linkedRoutes: raw.linkedRoutes,
            shuttle: raw.shuttle,
            boardingStops: raw.boardingStops,
        }),
    };
}

async function readBlobRevisionsForSlug(slug: string): Promise<WikiRevision[]> {
    const revIndexRes = await artifactStore
        .getJson<WikiRevisionMeta[]>(`${BLOB_REVISION_PREFIX}/${slug}/index.json`, {
            bypassTmp: true,
        })
        .catch(() => null);

    if (!revIndexRes?.data?.length) return [];

    const revs = await Promise.all(
        revIndexRes.data.map((meta) =>
            artifactStore
                .getJson<WikiRevision>(`${BLOB_REVISION_PREFIX}/${slug}/v${meta.version}.json`, {
                    bypassTmp: true,
                })
                .then((res) => res?.data ?? null)
                .catch(() => null)
        )
    );

    return revs
        .filter((r): r is WikiRevision => r !== null)
        .sort((a, b) => a.version - b.version);
}

/**
 * Idempotently imports a page (from legacy Vercel Blob) into Postgres.
 */
async function importDocumentIntoDb(
    db: WikiDatabase,
    doc: WikiPageDocument,
    revisions: WikiRevision[]
): Promise<WikiPageDocument | null> {
    await db.transaction(async (tx) => {
        await tx
            .insert(wikiPages)
            .values({
                slug: doc.slug,
                subtitle: doc.subtitle,
                pinColor: doc.pinColor ?? DEFAULT_WIKI_PIN_COLOR,
                lat: doc.lat ?? null,
                lng: doc.lng ?? null,
                tags: doc.tags,
                tagsText: doc.tags.join(" "),
                version: doc.version,
                isProtected: Boolean(doc.isProtected),
                pinned: false,
                lastEditorNickname: doc.lastEditor.nickname,
                lastEditorId: doc.lastEditor.editorId,
                markdownBody: doc.markdownBody,
                createdAt: new Date(doc.createdAt),
                updatedAt: new Date(doc.updatedAt),
            })
            .onConflictDoNothing({target: wikiPages.slug});

        const revList: WikiRevision[] =
            revisions.length > 0
                ? revisions
                : [
                    {
                        slug: doc.slug,
                        version: doc.version,
                        baseVersion: Math.max(0, doc.version - 1),
                        summary: UI_TEXT.WIKI.STORE_ERRORS.INITIAL_SUMMARY,
                        editor: doc.lastEditor,
                        createdAt: doc.updatedAt,
                        diffStats: computeWikiDiffStats(null, doc),
                        snapshot: doc,
                    },
                ];

        let previousDoc: WikiPageDocument | null = null;
        for (const rev of revList) {
            const isCp = shouldStoreCheckpoint(rev.version);
            const delta = !isCp && previousDoc ? computeWikiDelta(previousDoc, rev.snapshot) : null;

            await tx
                .insert(wikiRevisions)
                .values({
                    slug: rev.slug,
                    version: rev.version,
                    baseVersion: rev.baseVersion,
                    summary: rev.summary,
                    editorNickname: rev.editor.nickname,
                    editorId: rev.editor.editorId,
                    diffStats: rev.diffStats,
                    isCheckpoint: isCp || !previousDoc,
                    snapshot: isCp || !previousDoc ? rev.snapshot : null,
                    delta,
                    createdAt: new Date(rev.createdAt),
                })
                .onConflictDoNothing();

            previousDoc = rev.snapshot;
        }
    });

    const rows = await db
        .select()
        .from(wikiPages)
        .where(eq(wikiPages.slug, doc.slug))
        .limit(1);

    return rows[0] ? rowToDocument(rows[0]) : null;
}

export async function migrateSingleSlugFromBlob(
    db: WikiDatabase,
    slug: string
): Promise<WikiPageDocument | null> {
    const blobPageRes = await artifactStore
        .getJson<LegacyBlobDocument>(`${BLOB_PAGE_PREFIX}/${slug}.json`, {bypassTmp: true})
        .catch(() => null);

    if (blobPageRes?.data) {
        const normalized = normalizeBlobDocument(blobPageRes.data);
        const parsed = WikiPageDocumentSchema.safeParse(normalized);
        if (parsed.success) {
            const blobRevs = (await readBlobRevisionsForSlug(slug)).map((rev) => ({
                ...rev,
                snapshot: normalizeBlobDocument(rev.snapshot as LegacyBlobDocument),
            }));
            return importDocumentIntoDb(db, parsed.data, blobRevs);
        }
    }

    return null;
}

export async function ensureLegacyMigrated(db: WikiDatabase): Promise<void> {
    if (bootstrapPromise) {
        return bootstrapPromise;
    }

    bootstrapPromise = (async () => {
        const migratedCached = await distributedCache.get<boolean>(REDIS_MIGRATED_KEY, 250).catch(() => null);
        if (migratedCached === true) {
            return;
        }

        const existingRows = await db
            .select({
                slug: wikiPages.slug,
            })
            .from(wikiPages)
            .limit(1);
        if (existingRows.length > 0) {
            void distributedCache.set(REDIS_MIGRATED_KEY, true, 7 * 86400).catch(() => false);
            return;
        }

        const blobIndex = await artifactStore
            .getJson<WikiIndexData>(BLOB_INDEX_KEY, {bypassTmp: true})
            .catch(() => null);
        const blobSlugs = (blobIndex?.data?.pages ?? []).map((p) => p.slug);
        for (const candidateSlug of blobSlugs) {
            await migrateSingleSlugFromBlob(db, candidateSlug);
        }
        void distributedCache.set(REDIS_MIGRATED_KEY, true, 7 * 86400).catch(() => false);
    })().catch((err) => {
        bootstrapPromise = null;
        throw err;
    });

    return bootstrapPromise;
}
