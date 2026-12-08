import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {
    createWikiDiscussion,
    createWikiDiscussionComment,
    createWikiPage,
    revertWikiPage,
    updateWikiDiscussionStatus,
    updateWikiPage,
    updateWikiPagePin,
    WikiApiError,
} from "./api";
import type {WikiPageDocument} from "./types";

const {mockMutateAllWikiQueries} = vi.hoisted(() => ({
    mockMutateAllWikiQueries: vi.fn().mockResolvedValue([]),
}));

vi.mock("./hooks", () => ({
    mutateAllWikiQueries: mockMutateAllWikiQueries,
}));

const sampleDoc: WikiPageDocument = {
    slug: "연세대학교 미래캠퍼스",
    title: "연세대학교 미래캠퍼스",
    subtitle: "셔틀버스 안내",
    pinColor: "navy",
    lat: 37.2779,
    lng: 127.9026,
    tags: ["원주"],
    version: 2,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    lastEditor: {nickname: "테스터", editorId: "tester-1"},
    markdownBody: "## 안내",
};

describe("entities/wiki/api mutation client", () => {
    const fetchMock = vi.fn();

    beforeEach(() => {
        vi.stubGlobal("fetch", fetchMock);
        fetchMock.mockReset();
        mockMutateAllWikiQueries.mockClear();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("creates a wiki page, unwraps document, and revalidates wiki queries", async () => {
        fetchMock.mockResolvedValueOnce(
            new Response(JSON.stringify({document: sampleDoc}), {
                status: 201,
                headers: {"Content-Type": "application/json"},
            }),
        );

        const created = await createWikiPage({
            slug: sampleDoc.slug,
            title: sampleDoc.title,
            markdownBody: sampleDoc.markdownBody,
        });

        expect(created).toEqual(sampleDoc);
        expect(fetchMock).toHaveBeenCalledWith(
            "/api/wiki",
            expect.objectContaining({
                method: "POST",
                headers: {"Content-Type": "application/json"},
            }),
        );
        expect(mockMutateAllWikiQueries).toHaveBeenCalledTimes(1);
    });

    it("throws WikiApiError with conflict metadata on HTTP 409 without revalidating", async () => {
        fetchMock.mockResolvedValueOnce(
            new Response(
                JSON.stringify({
                    error: "문서가 다른 사용자에 의해 수정되었습니다.",
                    currentVersion: 5,
                    latestDocument: {...sampleDoc, version: 5},
                }),
                {status: 409, headers: {"Content-Type": "application/json"}},
            ),
        );

        let caught: unknown;
        try {
            await updateWikiPage(sampleDoc.slug, {
                baseVersion: 2,
                title: sampleDoc.title,
                markdownBody: "## 수정",
            });
        } catch (err) {
            caught = err;
        }

        expect(caught).toBeInstanceOf(WikiApiError);
        const apiErr = caught as WikiApiError;
        expect(apiErr.status).toBe(409);
        expect(apiErr.isConflict).toBe(true);
        expect(apiErr.currentVersion).toBe(5);
        expect(apiErr.latestDocument?.version).toBe(5);
        expect(apiErr.message).toContain("수정되었습니다");
        expect(mockMutateAllWikiQueries).not.toHaveBeenCalled();
    });

    it("updates wiki pin metadata via PATCH and allows opting out of revalidation", async () => {
        fetchMock.mockResolvedValueOnce(
            new Response(
                JSON.stringify({document: {...sampleDoc, pinColor: "emerald", version: 3}}),
                {status: 200, headers: {"Content-Type": "application/json"}},
            ),
        );

        const updated = await updateWikiPagePin(
            "연세대학교 미래캠퍼스",
            {baseVersion: 2, pinColor: "emerald", nickname: "테스터"},
            {revalidate: false},
        );

        expect(updated?.pinColor).toBe("emerald");
        expect(updated?.version).toBe(3);
        expect(fetchMock).toHaveBeenCalledWith(
            `/api/wiki/${encodeURIComponent("연세대학교 미래캠퍼스")}/pin`,
            expect.objectContaining({method: "PATCH"}),
        );
        expect(mockMutateAllWikiQueries).not.toHaveBeenCalled();
    });

    it("reverts a wiki page and propagates error message on failure", async () => {
        fetchMock.mockResolvedValueOnce(
            new Response(JSON.stringify({error: "보호된 문서입니다."}), {
                status: 403,
                headers: {"Content-Type": "application/json"},
            }),
        );

        await expect(
            revertWikiPage("원주역", {targetVersion: 1, baseVersion: 3}),
        ).rejects.toMatchObject({
            name: "WikiApiError",
            status: 403,
            message: "보호된 문서입니다.",
            isConflict: false,
        });
    });

    it("handles discussion thread creation, comment reply, and status update", async () => {
        const mockThread = {
            id: 42,
            slug: "원주역",
            title: "정류장 위치 문의",
            status: "open",
            author: {nickname: "익명", editorId: "e1"},
            commentCount: 1,
            lastCommentAt: "2026-01-01T00:00:00.000Z",
            createdAt: "2026-01-01T00:00:00.000Z",
            comments: [],
        };

        fetchMock
            .mockResolvedValueOnce(
                new Response(JSON.stringify({thread: mockThread}), {status: 201}),
            )
            .mockResolvedValueOnce(
                new Response(
                    JSON.stringify({
                        comment: {
                            id: 7,
                            threadId: 42,
                            body: "확인했습니다",
                            author: {nickname: "익명", editorId: "e1"},
                            createdAt: "2026-01-01T00:05:00.000Z",
                        },
                    }),
                    {status: 201},
                ),
            )
            .mockResolvedValueOnce(
                new Response(
                    JSON.stringify({thread: {...mockThread, status: "resolved"}}),
                    {status: 200},
                ),
            );

        const createdThread = await createWikiDiscussion("원주역", {
            title: "정류장 위치 문의",
            body: "어디서 타나요?",
            nickname: "익명",
        });
        expect(createdThread?.id).toBe(42);

        const comment = await createWikiDiscussionComment("원주역", 42, {
            body: "확인했습니다",
            nickname: "익명",
        });
        expect(comment?.id).toBe(7);

        const updatedThread = await updateWikiDiscussionStatus("원주역", 42, {
            status: "resolved",
            nickname: "익명",
        });
        expect(updatedThread?.status).toBe("resolved");
        expect(mockMutateAllWikiQueries).toHaveBeenCalledTimes(3);
    });
});
