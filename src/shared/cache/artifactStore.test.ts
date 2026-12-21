import {afterEach, describe, expect, it, vi} from "vitest";
import {artifactStore} from "./artifactStore";

const {mockBlobGet, mockBlobHead, mockBlobPut, mockFsp} = vi.hoisted(() => ({
    mockBlobGet: vi.fn(),
    mockBlobHead: vi.fn(),
    mockBlobPut: vi.fn(),
    mockFsp: {
        stat: vi.fn(),
        readFile: vi.fn(),
        mkdir: vi.fn(),
        writeFile: vi.fn(),
        rename: vi.fn(),
        unlink: vi.fn(),
    },
}));

vi.mock("@vercel/blob", () => ({
    get: mockBlobGet,
    head: mockBlobHead,
    put: mockBlobPut,
}));

vi.mock("fs/promises", () => ({
    default: mockFsp,
    ...mockFsp,
}));

describe("artifactStore durability and /tmp freshness", () => {
    afterEach(() => {
        vi.unstubAllEnvs();
        vi.clearAllMocks();
    });

    it("re-validates against Vercel Blob when /tmp mtime exceeds tmpMaxAgeMs", async () => {
        vi.stubEnv("BLOB_READ_WRITE_TOKEN", "test-blob-token");
        mockFsp.stat.mockResolvedValue({mtimeMs: Date.now() - 10 * 60 * 1000});
        mockFsp.readFile.mockResolvedValue(JSON.stringify({version: "stale-tmp"}));
        mockFsp.mkdir.mockResolvedValue(undefined);
        mockFsp.writeFile.mockResolvedValue(undefined);
        mockFsp.rename.mockResolvedValue(undefined);
        mockFsp.unlink.mockResolvedValue(undefined);

        const stream = new ReadableStream({
            start(controller) {
                controller.enqueue(new TextEncoder().encode(JSON.stringify({version: "fresh-blob"})));
                controller.close();
            },
        });
        mockBlobGet.mockResolvedValueOnce({statusCode: 200, stream});

        const res = await artifactStore.getJson<{ version: string }>("schedule.json", {tmpMaxAgeMs: 60_000});
        expect(res).toEqual({data: {version: "fresh-blob"}, source: "blob"});
        expect(mockBlobGet).toHaveBeenCalledWith("schedule.json", {access: "private"});
        await new Promise((r) => setTimeout(r, 0));
        expect(mockFsp.writeFile).toHaveBeenCalled();
        const writtenTempPath = String(mockFsp.writeFile.mock.calls[0]?.[0] ?? "");
        expect(writtenTempPath).toMatch(/\.tmp$/);
        expect(mockFsp.rename).toHaveBeenCalledWith(writtenTempPath, expect.stringMatching(/schedule\.json$/));
    });

    it("falls back to expired /tmp when Vercel Blob throws a transient error", async () => {
        vi.stubEnv("BLOB_READ_WRITE_TOKEN", "test-blob-token");
        mockFsp.stat.mockResolvedValue({mtimeMs: Date.now() - 10 * 60 * 1000});
        mockFsp.readFile.mockResolvedValue(JSON.stringify({version: "stale-tmp"}));
        mockBlobGet.mockRejectedValueOnce(new Error("Blob network error"));

        const res = await artifactStore.getJson<{ version: string }>("schedule.json", {tmpMaxAgeMs: 60_000});
        expect(res).toEqual({data: {version: "stale-tmp"}, source: "tmp"});
    });

    it("coalesces concurrent getJson reads for the same key into a single Blob call", async () => {
        vi.stubEnv("BLOB_READ_WRITE_TOKEN", "test-blob-token");
        mockFsp.stat.mockRejectedValue(new Error("ENOENT"));
        mockFsp.readFile.mockRejectedValue(new Error("ENOENT"));
        mockFsp.mkdir.mockResolvedValue(undefined);
        mockFsp.writeFile.mockResolvedValue(undefined);
        mockFsp.rename.mockResolvedValue(undefined);
        mockFsp.unlink.mockResolvedValue(undefined);

        mockBlobGet.mockImplementation(async () => {
            await new Promise((r) => setTimeout(r, 10));
            const stream = new ReadableStream({
                start(controller) {
                    controller.enqueue(new TextEncoder().encode(JSON.stringify({coalesced: true})));
                    controller.close();
                },
            });
            return {statusCode: 200, stream};
        });

        const [a, b] = await Promise.all([
            artifactStore.getJson<{ coalesced: boolean }>("routes/32020/test.json"),
            artifactStore.getJson<{ coalesced: boolean }>("routes/32020/test.json"),
        ]);

        expect(a?.data).toEqual({coalesced: true});
        expect(b?.data).toEqual({coalesced: true});
        expect(mockBlobGet).toHaveBeenCalledTimes(1);
    });

    it("reports checkHealth as ok even when Blob returns 404 not found, and unhealthy on auth errors", async () => {
        vi.stubEnv("BLOB_READ_WRITE_TOKEN", "test-blob-token");
        mockBlobHead.mockRejectedValueOnce(new Error("BlobNotFoundError: 404 Not Found"));
        const notFoundHealth = await artifactStore.checkHealth();
        expect(notFoundHealth.ok).toBe(true);
        expect(notFoundHealth.backend).toBe("vercel-blob");

        mockBlobHead.mockRejectedValueOnce(new Error("401 Unauthorized"));
        const authErrHealth = await artifactStore.checkHealth();
        expect(authErrHealth.ok).toBe(false);
    });

    it("rethrows Blob write errors when strict: true is passed to putJson", async () => {
        vi.stubEnv("BLOB_READ_WRITE_TOKEN", "test-blob-token");
        mockFsp.mkdir.mockResolvedValue(undefined);
        mockFsp.writeFile.mockResolvedValue(undefined);
        mockFsp.rename.mockResolvedValue(undefined);
        mockFsp.unlink.mockResolvedValue(undefined);
        mockBlobPut.mockRejectedValueOnce(new Error("Blob outage"));

        await expect(
            artifactStore.putJson("wiki/test.json", {ok: true}, {strict: true, skipPublicWrite: true})
        ).rejects.toThrow("Blob outage");

        mockBlobPut.mockRejectedValueOnce(new Error("Blob transient outage"));
        await expect(
            artifactStore.putJson("wiki/test.json", {ok: true}, {skipPublicWrite: true})
        ).resolves.toBeUndefined();
    });
});
