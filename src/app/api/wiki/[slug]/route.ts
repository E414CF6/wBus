import {type NextRequest, NextResponse} from "next/server";
import {WikiEditPayloadSchema} from "@entities/wiki";
import {
    deleteWikiPage,
    getWikiPage,
    saveWikiPageEdit,
    setWikiPageProtection,
} from "@entities/wiki/server";
import {isWikiAdminAuthorized} from "@shared/api/adminAuth";
import {UI_TEXT} from "@shared/config/locale";
import {
    authorizeWikiMutation,
    handleWikiApiError,
    resolveValidWikiSlugOrError,
    WIKI_NO_STORE_HEADERS,
} from "../wikiApiUtils";

export const dynamic = "force-dynamic";

export async function GET(
    _request: NextRequest,
    context: { params: Promise<{ slug: string }> }
) {
    try {
        const {slug: rawSlug} = await context.params;
        const slugCheck = resolveValidWikiSlugOrError(rawSlug);
        if ("response" in slugCheck) return slugCheck.response;

        const doc = await getWikiPage(slugCheck.slug);
        if (!doc) {
            return NextResponse.json(
                {error: UI_TEXT.WIKI.API_ERRORS.NOT_FOUND},
                {status: 404, headers: WIKI_NO_STORE_HEADERS}
            );
        }

        return NextResponse.json(doc, {headers: WIKI_NO_STORE_HEADERS});
    } catch (err) {
        return handleWikiApiError(err, UI_TEXT.WIKI.API_ERRORS.GET_FAILED);
    }
}

export async function PUT(
    request: NextRequest,
    context: { params: Promise<{ slug: string }> }
) {
    try {
        const {slug: rawSlug} = await context.params;
        const slugCheck = resolveValidWikiSlugOrError(rawSlug);
        if ("response" in slugCheck) return slugCheck.response;

        const body = await request.json().catch(() => null);
        const parsed = WikiEditPayloadSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json(
                {
                    error: parsed.error.issues[0]?.message || UI_TEXT.WIKI.API_ERRORS.INVALID_EDIT,
                    issues: parsed.error.issues,
                },
                {status: 400, headers: WIKI_NO_STORE_HEADERS}
            );
        }

        const auth = await authorizeWikiMutation(request, parsed.data, "edit");
        if ("response" in auth) return auth.response;

        const result = await saveWikiPageEdit({
            slug: slugCheck.slug,
            baseVersion: parsed.data.baseVersion,
            title: parsed.data.title,
            subtitle: parsed.data.subtitle,
            pinColor: parsed.data.pinColor,
            lat: parsed.data.lat,
            lng: parsed.data.lng,
            tags: parsed.data.tags,
            markdownBody: parsed.data.markdownBody,
            summary: parsed.data.summary,
            editor: auth.editor,
            isAdmin: auth.isAdmin,
        });

        return NextResponse.json(result, {headers: WIKI_NO_STORE_HEADERS});
    } catch (err) {
        return handleWikiApiError(err, UI_TEXT.WIKI.API_ERRORS.SAVE_FAILED);
    }
}

export async function PATCH(
    request: NextRequest,
    context: { params: Promise<{ slug: string }> }
) {
    try {
        if (!isWikiAdminAuthorized(request.headers.get("authorization"))) {
            return NextResponse.json(
                {error: UI_TEXT.WIKI.API_ERRORS.ADMIN_REQUIRED},
                {status: 401, headers: WIKI_NO_STORE_HEADERS}
            );
        }

        const {slug: rawSlug} = await context.params;
        const slugCheck = resolveValidWikiSlugOrError(rawSlug);
        if ("response" in slugCheck) return slugCheck.response;

        const body = (await request.json().catch(() => null)) as { isProtected?: boolean } | null;
        if (typeof body?.isProtected !== "boolean") {
            return NextResponse.json(
                {error: UI_TEXT.WIKI.API_ERRORS.IS_PROTECTED_REQUIRED},
                {status: 400, headers: WIKI_NO_STORE_HEADERS}
            );
        }

        const updated = await setWikiPageProtection(slugCheck.slug, body.isProtected);
        return NextResponse.json(updated, {headers: WIKI_NO_STORE_HEADERS});
    } catch (err) {
        return handleWikiApiError(err, UI_TEXT.WIKI.API_ERRORS.PROTECTION_FAILED);
    }
}

export async function DELETE(
    request: NextRequest,
    context: { params: Promise<{ slug: string }> }
) {
    try {
        if (!isWikiAdminAuthorized(request.headers.get("authorization"))) {
            return NextResponse.json(
                {error: UI_TEXT.WIKI.API_ERRORS.ADMIN_REQUIRED},
                {status: 401, headers: WIKI_NO_STORE_HEADERS}
            );
        }

        const {slug: rawSlug} = await context.params;
        const slugCheck = resolveValidWikiSlugOrError(rawSlug);
        if ("response" in slugCheck) return slugCheck.response;

        await deleteWikiPage(slugCheck.slug);
        return NextResponse.json({deleted: true, slug: slugCheck.slug}, {headers: WIKI_NO_STORE_HEADERS});
    } catch (err) {
        return handleWikiApiError(err, UI_TEXT.WIKI.API_ERRORS.DELETE_FAILED);
    }
}
