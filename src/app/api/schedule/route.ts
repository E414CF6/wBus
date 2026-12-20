import {getOrFetchSchedule, projectScheduleDataset} from "@entities/schedule/server";
import {type NextRequest, NextResponse} from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
    const startTime = Date.now();
    try {
        const {searchParams} = request.nextUrl;
        const viewParam = searchParams.get("view") === "summary" ? "summary" : "full";
        const routeNoParam = searchParams.get("routeNo")?.trim() || undefined;

        const {data: fullData, meta} = await getOrFetchSchedule(false);
        const data = projectScheduleDataset(fullData, {
            view: viewParam,
            routeNo: routeNoParam,
        });

        // Generate weak ETag scoped by updatedAt, route count, view mode, and optional route filter
        const scopeKey = `${viewParam}:${routeNoParam ?? "all"}`;
        const etag = `W/"wbus-sched-${meta.updatedAt ? new Date(meta.updatedAt).getTime() : "latest"}-${fullData.routes?.length || 0}-${scopeKey}"`;

        const cacheControlHeader = "public, max-age=60, s-maxage=3600, stale-while-revalidate=86400";

        // Conditional GET validation (supports single, comma-separated, and wildcard ETags)
        const ifNoneMatch = request.headers.get("if-none-match");
        if (ifNoneMatch) {
            const matches = ifNoneMatch
                .split(",")
                .map((tag) => tag.trim())
                .some((tag) => tag === "*" || tag === etag || tag === etag.replace(/^W\//, ""));
            if (matches) {
                return new NextResponse(null, {
                    status: 304,
                    headers: {
                        ETag: etag,
                        "Cache-Control": cacheControlHeader,
                    },
                });
            }
        }

        return NextResponse.json({
            success: true, data, meta, elapsedMs: Date.now() - startTime,
        }, {
            headers: {
                ETag: etag,
                "Cache-Control": cacheControlHeader,
            },
        });
    } catch (error) {
        console.error("API /api/schedule error:", error);
        const message =
            process.env.NODE_ENV === "development" && error instanceof Error
                ? error.message
                : "Failed to fetch schedule";
        return NextResponse.json({
            success: false, error: message,
        }, {status: 500});
    }
}
