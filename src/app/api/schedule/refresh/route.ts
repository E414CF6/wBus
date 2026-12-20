import {type NextRequest, NextResponse} from "next/server";

import {invalidateScheduleTag, refreshSchedule} from "@entities/schedule/server";
import {isAdminOrCronAuthorized, NO_STORE_HEADERS} from "@shared/api/adminAuth";
import {UI_TEXT} from "@shared/config/locale";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

async function handleRefresh(request: NextRequest) {
    const startTime = Date.now();
    try {
        const isAuthorized = isAdminOrCronAuthorized(request);

        const forceParam = request.nextUrl.searchParams.get("force") === "true";
        // Allow force refresh from client requests (with rate limit protection inside refreshSchedule)
        // or always for authorized requests (Vercel Cron / Admin)
        const force = forceParam || isAuthorized;
        const {refreshed, message, data, meta} = await refreshSchedule(force, isAuthorized);

        // Instantly purge Next.js Data Cache Tag if schedule was freshly scraped/updated
        if (refreshed) {
            try {
                invalidateScheduleTag();
            } catch (revalidateErr) {
                console.warn("[ScheduleRefresh] revalidate error:", revalidateErr);
            }
        }

        return NextResponse.json({
            success: true, refreshed, message, data, meta, elapsedMs: Date.now() - startTime,
        }, {headers: NO_STORE_HEADERS});
    } catch (error) {
        console.error("API /api/schedule/refresh error:", error);
        const message =
            process.env.NODE_ENV === "development" && error instanceof Error
                ? error.message
                : UI_TEXT.API.SCHEDULE_REFRESH_FAILED;
        return NextResponse.json({
            success: false, error: message,
        }, {status: 500});
    }
}

export async function GET(request: NextRequest) {
    return handleRefresh(request);
}

export async function POST(request: NextRequest) {
    return handleRefresh(request);
}
