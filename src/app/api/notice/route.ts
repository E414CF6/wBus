import {scrapeWonjuNoticeList} from "@entities/notice/server";
import {UI_TEXT} from "@shared/config/locale";
import {type NextRequest, NextResponse} from "next/server";

export const dynamic = "force-dynamic";

const ALLOWED_SEARCH_FIELDS = new Set(["title", "content", "writer", "all"]);
const MAX_PAGE = 500;
const MAX_SEARCH_TEXT_LENGTH = 100;

export async function GET(request: NextRequest) {
    try {
        const searchParams = request.nextUrl.searchParams;
        const parsedPage = Number.parseInt(searchParams.get("page") || "1", 10);
        const page = Number.isFinite(parsedPage) ? Math.min(MAX_PAGE, Math.max(1, parsedPage)) : 1;
        const searchText = (searchParams.get("searchText") || "").trim().slice(0, MAX_SEARCH_TEXT_LENGTH);
        const rawSearchGb = (searchParams.get("searchGb") || "title").trim().toLowerCase();
        const searchGb = ALLOWED_SEARCH_FIELDS.has(rawSearchGb) ? rawSearchGb : "title";

        const data = await scrapeWonjuNoticeList(page, searchText, searchGb);

        return NextResponse.json(
            {success: true, data},
            {
                headers: {
                    "Cache-Control":
                        "public, max-age=180, s-maxage=900, stale-while-revalidate=3600",
                },
            }
        );
    } catch (error) {
        console.error("API GET /api/notice error:", error);
        const message =
            process.env.NODE_ENV === "development" && error instanceof Error
                ? error.message
                : UI_TEXT.API.NOTICE_LIST_FAILED;
        return NextResponse.json(
            {
                success: false,
                error: message,
            },
            {status: 500}
        );
    }
}
