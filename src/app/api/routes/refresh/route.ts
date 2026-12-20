import {type NextRequest, NextResponse} from "next/server";

import {refreshRouteData} from "@entities/route/server";
import {createUnauthorizedAdminResponse, isAdminOrCronAuthorized, NO_STORE_HEADERS} from "@shared/api/adminAuth";
import {UI_TEXT} from "@shared/config/locale";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

function parseBoundedInt(raw: string | null, min: number, max: number): number | undefined {
    if (!raw) return undefined;
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed)) return undefined;
    return Math.min(max, Math.max(min, parsed));
}

async function handleRefresh(request: NextRequest) {
    const startTime = Date.now();
    try {
        if (!isAdminOrCronAuthorized(request)) {
            return createUnauthorizedAdminResponse();
        }

        const searchParams = request.nextUrl.searchParams;
        const routeFilter = searchParams.get("route");
        const rawMode = searchParams.get("mode");
        const mode: "quick" | "full" =
            rawMode === "quick" || rawMode === "full"
                ? rawMode
                : routeFilter
                    ? "quick"
                    : "full";
        const cityCode = searchParams.get("cityCode") || "32020";
        const maxRoutes = parseBoundedInt(searchParams.get("maxRoutes"), 1, 500);
        const cursor = parseBoundedInt(searchParams.get("cursor"), 0, 50_000);
        const timeBudgetMs = parseBoundedInt(searchParams.get("timeBudgetMs"), 1_000, 55_000);
        const resume = searchParams.get("resume") === "true";
        const force = searchParams.get("force") === "true";

        const result = await refreshRouteData({
            routeFilter,
            mode,
            cityCode,
            maxRoutes,
            cursor,
            resume,
            timeBudgetMs,
            force,
        });

        return NextResponse.json(
            {
                ...result,
                elapsedMs: Date.now() - startTime,
            },
            {headers: NO_STORE_HEADERS}
        );
    } catch (error) {
        console.error("API /api/routes/refresh error:", error);
        const message =
            process.env.NODE_ENV === "development" && error instanceof Error
                ? error.message
                : UI_TEXT.API.ROUTES_REFRESH_FAILED;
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
    return handleRefresh(request);
}

export async function POST(request: NextRequest) {
    return handleRefresh(request);
}
