"use client";

import {UI_TEXT} from "@shared/config/locale";
import {mutateAllWikiQueries} from "./hooks";
import type {
    WikiDiscussionComment,
    WikiDiscussionStatus,
    WikiDiscussionThread,
    WikiPageDocument,
    WikiPinColor,
} from "./types";

export interface WikiApiErrorPayload {
    error?: string;
    currentVersion?: number;
    latestDocument?: WikiPageDocument;

    [key: string]: unknown;
}

export class WikiApiError extends Error {
    readonly status: number;
    readonly payload: WikiApiErrorPayload | null;
    readonly currentVersion?: number;
    readonly latestDocument: WikiPageDocument | null;

    constructor(
        message: string,
        status: number,
        payload: WikiApiErrorPayload | null = null,
    ) {
        super(message);
        this.name = "WikiApiError";
        this.status = status;
        this.payload = payload;
        this.currentVersion =
            typeof payload?.currentVersion === "number" ? payload.currentVersion : undefined;
        this.latestDocument = (payload?.latestDocument as WikiPageDocument | undefined) ?? null;
    }

    get isConflict(): boolean {
        return this.status === 409 && typeof this.currentVersion === "number";
    }
}

export interface WikiMutationOptions {
    /** Revalidate all `/api/wiki*` SWR caches after mutation (default: `true`). */
    revalidate?: boolean;
}

export interface CreateWikiPageInput {
    slug: string;
    title: string;
    subtitle?: string;
    pinColor?: WikiPinColor;
    lat?: number;
    lng?: number;
    tags?: string[];
    markdownBody: string;
    nickname?: string;
    summary?: string;
    website?: string;
}

export interface UpdateWikiPageInput {
    baseVersion: number;
    title: string;
    subtitle?: string;
    pinColor?: WikiPinColor;
    lat?: number | null;
    lng?: number | null;
    tags?: string[];
    markdownBody: string;
    nickname?: string;
    summary?: string;
    website?: string;
}

export interface UpdateWikiPagePinInput {
    baseVersion: number;
    pinColor?: WikiPinColor;
    lat?: number | null;
    lng?: number | null;
    nickname?: string;
}

export interface RevertWikiPageInput {
    targetVersion: number;
    baseVersion: number;
    nickname?: string;
    summary?: string;
}

export interface CreateWikiDiscussionInput {
    title: string;
    body: string;
    nickname?: string;
    website?: string;
}

export interface UpdateWikiDiscussionStatusInput {
    status: WikiDiscussionStatus;
    nickname?: string;
}

export interface CreateWikiDiscussionCommentInput {
    body: string;
    nickname?: string;
    website?: string;
}

async function requestWikiMutation<T>(
    url: string,
    method: "POST" | "PUT" | "PATCH",
    payload: unknown,
    fallbackError: (status: number) => string,
    options?: WikiMutationOptions,
): Promise<T> {
    const res = await fetch(url, {
        method,
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify(payload),
    });

    const body = (await res.json().catch(() => null)) as WikiApiErrorPayload | null;
    if (!res.ok) {
        const message =
            (typeof body?.error === "string" && body.error) || fallbackError(res.status);
        throw new WikiApiError(message, res.status, body);
    }

    if (options?.revalidate !== false) {
        await mutateAllWikiQueries().catch(() => []);
    }

    return body as T;
}

export async function createWikiPage(
    input: CreateWikiPageInput,
    options?: WikiMutationOptions,
): Promise<WikiPageDocument> {
    const body = await requestWikiMutation<{ document?: WikiPageDocument } & WikiPageDocument>(
        "/api/wiki",
        "POST",
        input,
        (status) => UI_TEXT.WIKI.CREATE_FORM.CREATE_FAILED_STATUS(status),
        options,
    );
    return (body?.document ?? body) as WikiPageDocument;
}

export async function updateWikiPage(
    slug: string,
    input: UpdateWikiPageInput,
    options?: WikiMutationOptions,
): Promise<WikiPageDocument> {
    const body = await requestWikiMutation<{ document?: WikiPageDocument } & WikiPageDocument>(
        `/api/wiki/${encodeURIComponent(slug)}`,
        "PUT",
        input,
        (status) =>
            status === 409
                ? UI_TEXT.WIKI.EDIT_FORM.CONFLICT_DEFAULT
                : UI_TEXT.WIKI.EDIT_FORM.SAVE_FAILED_STATUS(status),
        options,
    );
    return (body?.document ?? body) as WikiPageDocument;
}

export async function updateWikiPagePin(
    slug: string,
    input: UpdateWikiPagePinInput,
    options?: WikiMutationOptions,
): Promise<WikiPageDocument | undefined> {
    const fallbackStatus =
        input.lat !== undefined || input.lng !== undefined
            ? UI_TEXT.WIKI.PIN_ACTIONS.MOVE_FAILED_STATUS
            : UI_TEXT.WIKI.PIN_ACTIONS.COLOR_CHANGE_FAILED_STATUS;
    const body = await requestWikiMutation<{ document?: WikiPageDocument }>(
        `/api/wiki/${encodeURIComponent(slug)}/pin`,
        "PATCH",
        input,
        fallbackStatus,
        options,
    );
    return body?.document;
}

export async function revertWikiPage(
    slug: string,
    input: RevertWikiPageInput,
    options?: WikiMutationOptions,
): Promise<WikiPageDocument | undefined> {
    const body = await requestWikiMutation<{ document?: WikiPageDocument }>(
        `/api/wiki/${encodeURIComponent(slug)}/revert`,
        "POST",
        input,
        () => UI_TEXT.WIKI.HISTORY.REVERT_FAILED,
        options,
    );
    return body?.document;
}

export async function createWikiDiscussion(
    slug: string,
    input: CreateWikiDiscussionInput,
    options?: WikiMutationOptions,
): Promise<WikiDiscussionThread | undefined> {
    const body = await requestWikiMutation<{ thread?: WikiDiscussionThread }>(
        `/api/wiki/${encodeURIComponent(slug)}/discussions`,
        "POST",
        input,
        (status) => UI_TEXT.WIKI.DISCUSSION.CREATE_FAILED_STATUS(status),
        options,
    );
    return body?.thread;
}

export async function updateWikiDiscussionStatus(
    slug: string,
    threadId: number,
    input: UpdateWikiDiscussionStatusInput,
    options?: WikiMutationOptions,
): Promise<WikiDiscussionThread | undefined> {
    const body = await requestWikiMutation<{ thread?: WikiDiscussionThread }>(
        `/api/wiki/${encodeURIComponent(slug)}/discussions/${threadId}`,
        "PATCH",
        input,
        (status) => UI_TEXT.WIKI.DISCUSSION.STATUS_FAILED_STATUS(status),
        options,
    );
    return body?.thread;
}

export async function createWikiDiscussionComment(
    slug: string,
    threadId: number,
    input: CreateWikiDiscussionCommentInput,
    options?: WikiMutationOptions,
): Promise<WikiDiscussionComment | undefined> {
    const body = await requestWikiMutation<{ comment?: WikiDiscussionComment }>(
        `/api/wiki/${encodeURIComponent(slug)}/discussions/${threadId}/comments`,
        "POST",
        input,
        (status) => UI_TEXT.WIKI.DISCUSSION.REPLY_FAILED_STATUS(status),
        options,
    );
    return body?.comment;
}
