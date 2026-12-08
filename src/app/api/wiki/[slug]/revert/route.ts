import {type NextRequest, NextResponse} from "next/server";
import {WikiRevertPayloadSchema} from "@entities/wiki";
import {revertWikiPage} from "@entities/wiki/server";
import {UI_TEXT} from "@shared/config/locale";
import {
    authorizeWikiMutation,
    handleWikiApiError,
    resolveValidWikiSlugOrError,
    WIKI_NO_STORE_HEADERS,
} from "../../wikiApiUtils";

export const dynamic = "force-dynamic";

export async function POST(
    request: NextRequest,
    context: { params: Promise<{ slug: string }> }
) {
    try {
        const {slug: rawSlug} = await context.params;
        const slugCheck = resolveValidWikiSlugOrError(rawSlug);
        if ("response" in slugCheck) return slugCheck.response;

        const body = await request.json().catch(() => null);
        const parsed = WikiRevertPayloadSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json(
                {error: parsed.error.issues[0]?.message || UI_TEXT.WIKI.API_ERRORS.INVALID_REVERT},
                {status: 400, headers: WIKI_NO_STORE_HEADERS}
            );
        }

        const auth = await authorizeWikiMutation(request, parsed.data, "revert");
        if ("response" in auth) return auth.response;

        const result = await revertWikiPage({
            slug: slugCheck.slug,
            targetVersion: parsed.data.targetVersion,
            baseVersion: parsed.data.baseVersion,
            editor: auth.editor,
            summary: parsed.data.summary,
            isAdmin: auth.isAdmin,
        });

        return NextResponse.json(result, {headers: WIKI_NO_STORE_HEADERS});
    } catch (err) {
        return handleWikiApiError(err, UI_TEXT.WIKI.API_ERRORS.REVERT_FAILED);
    }
}
