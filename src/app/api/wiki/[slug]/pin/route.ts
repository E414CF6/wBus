import {type NextRequest, NextResponse} from "next/server";
import {WikiPinPatchPayloadSchema} from "@entities/wiki";
import {updateWikiPinMeta} from "@entities/wiki/server";
import {UI_TEXT} from "@shared/config/locale";
import {
    authorizeWikiMutation,
    handleWikiApiError,
    resolveValidWikiSlugOrError,
    WIKI_NO_STORE_HEADERS,
} from "../../wikiApiUtils";

export const dynamic = "force-dynamic";

export async function PATCH(
    request: NextRequest,
    context: { params: Promise<{ slug: string }> }
) {
    try {
        const {slug: rawSlug} = await context.params;
        const slugCheck = resolveValidWikiSlugOrError(rawSlug);
        if ("response" in slugCheck) return slugCheck.response;

        const body = await request.json().catch(() => null);
        const parsed = WikiPinPatchPayloadSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json(
                {
                    error: parsed.error.issues[0]?.message || UI_TEXT.WIKI.API_ERRORS.INVALID_PIN_PATCH,
                    issues: parsed.error.issues,
                },
                {status: 400, headers: WIKI_NO_STORE_HEADERS}
            );
        }

        const auth = await authorizeWikiMutation(request, parsed.data, "edit");
        if ("response" in auth) return auth.response;

        const result = await updateWikiPinMeta({
            slug: slugCheck.slug,
            baseVersion: parsed.data.baseVersion,
            lat: parsed.data.lat,
            lng: parsed.data.lng,
            pinColor: parsed.data.pinColor,
            summary: parsed.data.summary,
            editor: auth.editor,
            isAdmin: auth.isAdmin,
        });

        return NextResponse.json(result, {headers: WIKI_NO_STORE_HEADERS});
    } catch (err) {
        return handleWikiApiError(err, UI_TEXT.WIKI.API_ERRORS.PIN_UPDATE_FAILED);
    }
}
