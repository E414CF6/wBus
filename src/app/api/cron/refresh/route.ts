import {type NextRequest, NextResponse} from "next/server";

import {refreshRouteData} from "@entities/route/server";
import {invalidateScheduleTag, refreshSchedule} from "@entities/schedule/server";
import {createUnauthorizedAdminResponse, isAdminOrCronAuthorized, NO_STORE_HEADERS} from "@shared/api/adminAuth";
import {UI_TEXT} from "@shared/config/locale";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

function getKstDayOfWeek(date = new Date()): number {
    const weekday = new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Seoul",
        weekday: "short",
    }).format(date);
    const map: Record<string, number> = {Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6};
    return map[weekday] ?? date.getUTCDay();
}

function parseBoundedInt(raw: string | null, min: number, max: number): number | undefined {
    if (!raw) return undefined;
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed)) return undefined;
    return Math.min(max, Math.max(min, parsed));
}

/**
 * Unified Cron Job endpoint designed for Vercel Cron
 * Handles schedule updates daily, and optionally route/station dataset sync weekly (on Sundays KST)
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
        const todayDayOfWeek = getKstDayOfWeek(); // 0 is Sunday (Asia/Seoul)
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
            const rawMode = searchParams.get("mode");
            const mode: "quick" | "full" = rawMode === "full" ? "full" : "quick";
            const cityCode = searchParams.get("cityCode") || undefined;
            const cursor = parseBoundedInt(searchParams.get("cursor"), 0, 50_000);
            const maxRoutes = parseBoundedInt(searchParams.get("maxRoutes"), 1, 500);
            const resume = searchParams.get("resume") === "true";
            const force = searchParams.get("force") === "true";

            try {
                routeResult = await refreshRouteData({
                    mode,
                    cityCode,
                    cursor,
                    maxRoutes,
                    resume,
                    force,
                });
            } catch (routeErr) {
                console.warn("[CronRefresh] Route sync warning:", routeErr);
                routeResult = {
                    success: false,
                    refreshed: false,
                    message:
                        process.env.NODE_ENV === "development" && routeErr instanceof Error
                            ? routeErr.message
                            : UI_TEXT.API.CRON_ROUTES_FAILED,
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
        const message =
            process.env.NODE_ENV === "development" && error instanceof Error
                ? error.message
                : UI_TEXT.API.CRON_UNIFIED_FAILED;
        return NextResponse.json(
            {
                success: false,
                error: message,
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
