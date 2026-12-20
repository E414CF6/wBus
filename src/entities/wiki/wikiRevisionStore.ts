import "server-only";

import {and, asc, desc, eq, lte, gte} from "drizzle-orm";
import {type WikiDatabase, type WikiPageRow, type WikiRevisionRow, wikiRevisions} from "@shared/db";
import {applyWikiDelta} from "./lib/wikiDelta";
import {DEFAULT_WIKI_PIN_COLOR} from "./schemas";
import type {WikiPageDocument, WikiRevision, WikiRevisionMeta} from "./types";

export function rowToDocument(row: WikiPageRow): WikiPageDocument {
    const hasCoords = typeof row.lat === "number" && typeof row.lng === "number";
    return {
        slug: row.slug,
        title: row.slug,
        subtitle: row.subtitle,
        pinColor: row.pinColor ?? DEFAULT_WIKI_PIN_COLOR,
        ...(hasCoords ? {lat: row.lat as number, lng: row.lng as number} : {}),
        tags: row.tags ?? [],
        version: row.version,
        createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
        updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
        lastEditor: {
            nickname: row.lastEditorNickname,
            editorId: row.lastEditorId,
        },
        isProtected: row.isProtected,
        markdownBody: row.markdownBody,
    };
}

export function rowToRevisionMeta(row: WikiRevisionRow): WikiRevisionMeta {
    return {
        slug: row.slug,
        version: row.version,
        baseVersion: row.baseVersion,
        summary: row.summary,
        editor: {
            nickname: row.editorNickname,
            editorId: row.editorId,
        },
        createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
        diffStats: row.diffStats,
    };
}

export type DbExecutor = Pick<WikiDatabase, "select">;

export async function reconstructRevision(
    executor: DbExecutor,
    slug: string,
    targetVersion: number,
    isProtected?: boolean
): Promise<WikiRevision | null> {
    const targetRows = await executor
        .select()
        .from(wikiRevisions)
        .where(and(eq(wikiRevisions.slug, slug), eq(wikiRevisions.version, targetVersion)))
        .limit(1);

    const targetRow = targetRows[0];
    if (!targetRow) return null;

    if (targetRow.isCheckpoint && targetRow.snapshot) {
        return {
            ...rowToRevisionMeta(targetRow),
            snapshot: {
                ...targetRow.snapshot,
                ...(isProtected !== undefined ? {isProtected} : {}),
            },
        };
    }

    // Locate the nearest prior checkpoint <= targetVersion
    const checkpointRows = await executor
        .select({version: wikiRevisions.version})
        .from(wikiRevisions)
        .where(
            and(
                eq(wikiRevisions.slug, slug),
                lte(wikiRevisions.version, targetVersion),
                eq(wikiRevisions.isCheckpoint, true)
            )
        )
        .orderBy(desc(wikiRevisions.version))
        .limit(1);

    const startVersion = checkpointRows[0]?.version ?? 1;

    const chainRows = await executor
        .select()
        .from(wikiRevisions)
        .where(
            and(
                eq(wikiRevisions.slug, slug),
                gte(wikiRevisions.version, startVersion),
                lte(wikiRevisions.version, targetVersion)
            )
        )
        .orderBy(asc(wikiRevisions.version));

    if (chainRows.length === 0) return null;

    let currentDoc: WikiPageDocument | null = null;
    for (const row of chainRows) {
        if (row.snapshot) {
            currentDoc = row.snapshot;
        } else if (currentDoc && row.delta) {
            currentDoc = applyWikiDelta(currentDoc, row.delta, {
                version: row.version,
                editor: {
                    nickname: row.editorNickname,
                    editorId: row.editorId,
                },
                createdAt:
                    row.createdAt instanceof Date
                        ? row.createdAt.toISOString()
                        : String(row.createdAt),
                isProtected,
            });
        } else {
            return null;
        }
    }

    if (!currentDoc) return null;

    return {
        ...rowToRevisionMeta(targetRow),
        snapshot: {
            ...currentDoc,
            slug,
            title: currentDoc.title || slug,
            ...(isProtected !== undefined ? {isProtected} : {}),
        },
    };
}
