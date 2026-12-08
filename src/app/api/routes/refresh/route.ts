import {type NextRequest, NextResponse} from "next/server";

import {refreshRouteData} from "@entities/route/server";
import {createUnauthorizedAdminResponse, isAdminOrCronAuthorized, NO_STORE_HEADERS} from "@shared/api/adminAuth";
import {UI_TEXT} from "@shared/config/locale";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

async function handleRefresh(request: NextRequest) {
    const startTime = Date.now();
    try {
        if (!isAdminOrCronAuthorized(request)) {
            return createUnauthorizedAdminResponse();
        }

        const searchParams = request.nextUrl.searchParams;
        const routeFilter = searchParams.get("route");
        const mode = (searchParams.get("mode") as "quick" | "full") || (routeFilter ? "quick" : "full");
        const cityCode = searchParams.get("cityCode") || "32020";
        const maxRoutesParam = searchParams.get("maxRoutes");
        const maxRoutes = maxRoutesParam ? parseInt(maxRoutesParam, 10) : undefined;
        const cursorParam = searchParams.get("cursor");
        const cursor = cursorParam ? parseInt(cursorParam, 10) : undefined;
        const timeBudgetParam = searchParams.get("timeBudgetMs");
        const timeBudgetMs = timeBudgetParam ? parseInt(timeBudgetParam, 10) : undefined;
        const resume = searchParams.get("resume") === "true";
        const force = searchParams.get("force") === "true";

        const result = await refreshRouteData({
            routeFilter,
            mode,
            cityCode,
            maxRoutes: Number.isFinite(maxRoutes) ? maxRoutes : undefined,
            cursor: Number.isFinite(cursor) ? cursor : undefined,
            resume,
            timeBudgetMs: Number.isFinite(timeBudgetMs) ? timeBudgetMs : undefined,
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
        return NextResponse.json(
            {
                success: false,
                error: error instanceof Error ? error.message : UI_TEXT.API.ROUTES_REFRESH_FAILED,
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
