import {timingSafeEqual} from "node:crypto";
import {NextResponse} from "next/server";
import {UI_TEXT} from "@shared/config/locale";

export const NO_STORE_HEADERS = {
    "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0, s-maxage=0",
    Pragma: "no-cache",
    Expires: "0",
} as const;

export function safeBearerMatch(authHeader: string | null, secret: string): boolean {
    if (!authHeader || !secret) return false;
    const expected = Buffer.from(`Bearer ${secret}`, "utf8");
    const actual = Buffer.from(authHeader, "utf8");
    if (expected.length !== actual.length) return false;
    return timingSafeEqual(expected, actual);
}

function isAuthorizedWithSecret(authHeader: string | null, secret: string | undefined): boolean {
    const normalizedSecret = secret?.trim();
    if (!normalizedSecret) {
        return process.env.NODE_ENV === "development";
    }
    return safeBearerMatch(authHeader, normalizedSecret);
}

export function isAdminOrCronAuthorized(request: Request): boolean {
    const secret = process.env.CRON_SECRET || process.env.ADMIN_KEY;
    return isAuthorizedWithSecret(request.headers.get("authorization"), secret);
}

export function isWikiAdminAuthorized(authHeader: string | null): boolean {
    const secret = process.env.ADMIN_KEY || process.env.CRON_SECRET;
    return isAuthorizedWithSecret(authHeader, secret);
}

export function createUnauthorizedAdminResponse(): NextResponse {
    return NextResponse.json(
        {success: false, error: UI_TEXT.API.AUTH_REQUIRED},
        {status: 401, headers: NO_STORE_HEADERS}
    );
}
