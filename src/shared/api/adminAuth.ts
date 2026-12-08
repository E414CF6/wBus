import {NextResponse} from "next/server";
import {UI_TEXT} from "@shared/config/locale";

export const NO_STORE_HEADERS = {
    "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0, s-maxage=0",
    Pragma: "no-cache",
    Expires: "0",
} as const;

export function isAdminOrCronAuthorized(request: Request): boolean {
    const secret = process.env.CRON_SECRET || process.env.ADMIN_KEY;
    const authHeader = request.headers.get("authorization");
    return secret ? authHeader === `Bearer ${secret}` : process.env.NODE_ENV === "development";
}

export function createUnauthorizedAdminResponse(): NextResponse {
    return NextResponse.json(
        {success: false, error: UI_TEXT.API.AUTH_REQUIRED},
        {status: 401, headers: NO_STORE_HEADERS}
    );
}
