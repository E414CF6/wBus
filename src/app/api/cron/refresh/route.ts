import {type NextRequest, NextResponse} from "next/server";

import {refreshRouteData} from "@entities/route/server";
import {invalidateScheduleTag, refreshSchedule} from "@entities/schedule/server";
import {createUnauthorizedAdminResponse, isAdminOrCronAuthorized, NO_STORE_HEADERS} from "@shared/api/adminAuth";
import {UI_TEXT} from "@shared/config/locale";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

/**
 * Unified Cron Job endpoint designed for Vercel Cron
 * Handles schedule updates daily, and optionally route/station dataset sync weekly (on Sundays)
 * or when target=all is specified.
 */
async function handleUnifiedCron(request: NextRequest) {
    const startTime = Date.now();
    try {
        if (!isAdminOrCronAuthorized(request)) {
            return createUnauthorizedAdminResponse();
        }

        const searchParams = request.nextUrl.searchParams;
        const target = searchParams.get("target") || "auto";
        const todayDayOfWeek = new Date().getUTCDay(); // 0 is Sunday
        const runSchedule = target === "schedule" || target === "all" || target === "auto";
        const runRoutes =
            target === "routes" ||
            target === "all" ||
            (target === "auto" && todayDayOfWeek === 0);

        let scheduleResult: {
            refreshed: boolean;
            message: string;
            totalRoutes?: number;
        } | null = null;

        // 1. Refresh bus schedules when target includes schedules
        if (runSchedule) {
            const res = await refreshSchedule(true, true);
            scheduleResult = {
                refreshed: res.refreshed,
                message: res.message,
                totalRoutes: res.data?.totalRoutes,
            };
            if (res.refreshed) {
                try {
                    invalidateScheduleTag();
                } catch (revalErr) {
                    console.warn("[CronRefresh] Schedule revalidate error:", revalErr);
                }
            }
        }

        // 2. Refresh route/polyline dataset when target includes routes
        let routeResult = null;
        if (runRoutes) {
            const mode = (searchParams.get("mode") as "quick" | "full") || "quick";
            const cityCode = searchParams.get("cityCode") || undefined;
            const cursorParam = searchParams.get("cursor");
            const cursor = cursorParam ? parseInt(cursorParam, 10) : undefined;
            const maxRoutesParam = searchParams.get("maxRoutes");
            const maxRoutes = maxRoutesParam ? parseInt(maxRoutesParam, 10) : undefined;
            const resume = searchParams.get("resume") === "true";
            const force = searchParams.get("force") === "true";

            try {
                routeResult = await refreshRouteData({
                    mode,
                    cityCode,
                    cursor: Number.isFinite(cursor) ? cursor : undefined,
                    maxRoutes: Number.isFinite(maxRoutes) ? maxRoutes : undefined,
                    resume,
                    force,
                });
            } catch (routeErr) {
                console.warn("[CronRefresh] Route sync warning:", routeErr);
                routeResult = {
                    success: false,
                    refreshed: false,
                    message: routeErr instanceof Error ? routeErr.message : UI_TEXT.API.CRON_ROUTES_FAILED,
                    totalRoutesProcessed: 0,
                    routesCount: 0,
                    elapsedMs: 0,
                };
            }
        }

        return NextResponse.json(
            {
                success: true,
                target,
                schedule: scheduleResult,
                routes: routeResult,
                elapsedMs: Date.now() - startTime,
            },
            {headers: NO_STORE_HEADERS}
        );
    } catch (error) {
        console.error("API /api/cron/refresh error:", error);
        return NextResponse.json(
            {
                success: false,
                error: error instanceof Error ? error.message : UI_TEXT.API.CRON_UNIFIED_FAILED,
            },
            {status: 500}
        );
    }
}

export async function GET(request: NextRequest) {
    return handleUnifiedCron(request);
}

export async function POST(request: NextRequest) {
    return handleUnifiedCron(request);
}
