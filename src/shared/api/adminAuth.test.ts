import {afterEach, describe, expect, it, vi} from "vitest";
import {
    createUnauthorizedAdminResponse,
    isAdminOrCronAuthorized,
    isWikiAdminAuthorized,
    NO_STORE_HEADERS,
    safeBearerMatch,
} from "./adminAuth";

describe("adminAuth", () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it("authorizes matching CRON_SECRET bearer token", () => {
        vi.stubEnv("CRON_SECRET", "cron-secret-123");
        vi.stubEnv("ADMIN_KEY", "admin-secret-456");

        const validReq = new Request("http://localhost/api/cron/refresh", {
            headers: {authorization: "Bearer cron-secret-123"},
        });
        const invalidReq = new Request("http://localhost/api/cron/refresh", {
            headers: {authorization: "Bearer wrong"},
        });

        expect(isAdminOrCronAuthorized(validReq)).toBe(true);
        expect(isAdminOrCronAuthorized(invalidReq)).toBe(false);
    });

    it("falls back to ADMIN_KEY when CRON_SECRET is unset", () => {
        vi.stubEnv("CRON_SECRET", "");
        vi.stubEnv("ADMIN_KEY", "admin-only-key");

        const validReq = new Request("http://localhost/api/routes/refresh", {
            headers: {authorization: "Bearer admin-only-key"},
        });
        expect(isAdminOrCronAuthorized(validReq)).toBe(true);
    });

    it("allows unauthenticated requests only in development when no secret is configured", () => {
        vi.stubEnv("CRON_SECRET", "");
        vi.stubEnv("ADMIN_KEY", "");
        vi.stubEnv("NODE_ENV", "development");
        expect(isAdminOrCronAuthorized(new Request("http://localhost/api/cron/refresh"))).toBe(true);

        vi.stubEnv("NODE_ENV", "production");
        expect(isAdminOrCronAuthorized(new Request("http://localhost/api/cron/refresh"))).toBe(false);
    });

    it("returns 401 JSON with no-store headers from createUnauthorizedAdminResponse", async () => {
        const res = createUnauthorizedAdminResponse();
        expect(res.status).toBe(401);
        expect(res.headers.get("Cache-Control")).toBe(NO_STORE_HEADERS["Cache-Control"]);
        const body = await res.json();
        expect(body.success).toBe(false);
    });

    it("performs timing-safe bearer matching and wiki admin precedence", () => {
        expect(safeBearerMatch("Bearer secret-abc", "secret-abc")).toBe(true);
        expect(safeBearerMatch("Bearer secret-abd", "secret-abc")).toBe(false);
        expect(safeBearerMatch("Bearer short", "secret-abc")).toBe(false);
        expect(safeBearerMatch(null, "secret-abc")).toBe(false);

        vi.stubEnv("ADMIN_KEY", "wiki-admin-key");
        vi.stubEnv("CRON_SECRET", "cron-key");
        expect(isWikiAdminAuthorized("Bearer wiki-admin-key")).toBe(true);
        expect(isWikiAdminAuthorized("Bearer cron-key")).toBe(false);
    });
});
