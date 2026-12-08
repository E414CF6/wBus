import type {ShuttleInboundItem, ShuttleOutboundItem, ShuttleStopLocation} from "@entities/schedule";
import type {
    WikiDiffStats,
    WikiEditorInfo,
    WikiFieldsPatch,
    WikiMarkdownPatch,
    WikiMarkdownPatchOp,
    WikiPageDocument,
    WikiPinColor,
    WikiRevisionDelta,
} from "@shared/db/schema";

export type {
    WikiDiffStats,
    WikiEditorInfo,
    WikiFieldsPatch,
    WikiMarkdownPatch,
    WikiMarkdownPatchOp,
    WikiPageDocument,
    WikiPinColor,
    WikiRevisionDelta,
};

export interface WikiLinkedRoute {
    routeNo: string;
    cityCode: string;
    label?: string;
    description?: string;
    destLabel?: string;
    originLabel?: string;
    viaStops?: string;
    note?: string;
}

export interface WikiBoardingStop {
    id: string;
    number?: number;
    name: string;
    shortName?: string;
    lat: number;
    lng: number;
    locationDescription: string;
    directionTag: "시내방면" | "학교방면" | "공통";
    tips?: string;
}

export interface WikiShuttleBlock {
    enabled: boolean;
    title: string;
    stop_locations: ShuttleStopLocation[];
    inbound_to_campus: ShuttleInboundItem[];
    outbound_from_campus: ShuttleOutboundItem[];
    guidelines: string[];
}

export interface WikiRevision {
    slug: string;
    version: number;
    baseVersion: number;
    summary: string;
    editor: WikiEditorInfo;
    createdAt: string;
    diffStats: WikiDiffStats;
    snapshot: WikiPageDocument;
}

export interface WikiRevisionMeta {
    slug: string;
    version: number;
    baseVersion: number;
    summary: string;
    editor: WikiEditorInfo;
    createdAt: string;
    diffStats: WikiDiffStats;
}

export interface WikiPageSummary {
    slug: string;
    title: string;
    subtitle: string;
    pinColor: WikiPinColor;
    lat?: number;
    lng?: number;
    tags: string[];
    version: number;
    updatedAt: string;
    lastEditor: WikiEditorInfo;
    isProtected?: boolean;
    hasShuttle: boolean;
    linkedRouteCount: number;
    boardingStopCount: number;
    pinned?: boolean;
}

export interface WikiRecentChangeItem {
    slug: string;
    title: string;
    pinColor: WikiPinColor;
    version: number;
    summary: string;
    editor: WikiEditorInfo;
    createdAt: string;
    diffStats: WikiDiffStats;
}

export interface WikiIndexData {
    updatedAt: string;
    pages: WikiPageSummary[];
    recentChanges: WikiRecentChangeItem[];
    totalCount?: number;
    hasMore?: boolean;
}

export type WikiDiscussionStatus = "open" | "resolved";

export interface WikiDiscussionComment {
    id: number;
    threadId: number;
    body: string;
    author: WikiEditorInfo;
    createdAt: string;
}

export interface WikiDiscussionThread {
    id: number;
    slug: string;
    title: string;
    status: WikiDiscussionStatus;
    author: WikiEditorInfo;
    commentCount: number;
    lastCommentAt: string;
    resolvedBy?: WikiEditorInfo | null;
    resolvedAt?: string | null;
    createdAt: string;
    comments: WikiDiscussionComment[];
}

export interface WikiDiscussionsResponse {
    slug: string;
    openCount: number;
    resolvedCount: number;
    threads: WikiDiscussionThread[];
}
