import {type NextRequest, NextResponse} from "next/server";

/**
 * Redirects legacy `/?page=wiki` URLs to `/` before page rendering so `/` can stay statically prerendered
 * without triggering a Next.js config redirect query-preservation loop.
 */
export function proxy(request: NextRequest) {
    if (request.nextUrl.searchParams.get("page") === "wiki") {
        return NextResponse.redirect(new URL("/", request.url));
    }
    return NextResponse.next();
}

export const config = {
    matcher: "/",
};
