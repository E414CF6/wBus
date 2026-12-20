import {type NextRequest, NextResponse} from "next/server";

export const dynamic = "force-dynamic";

const WONJU_ITS_ORIGIN = "http://its.wonju.go.kr";
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB safety cap
const ALLOWED_IMAGE_TYPES = new Set([
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/gif",
    "image/webp",
    "image/avif",
]);

function sanitizeAssetPath(rawPath: string | null): string | null {
    if (!rawPath) return null;
    const trimmed = rawPath.trim();
    if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
        return null;
    }
    if (trimmed.includes("..") || /[\r\n\0]/.test(trimmed)) {
        return null;
    }
    try {
        const parsed = new URL(trimmed, WONJU_ITS_ORIGIN);
        if (parsed.origin !== WONJU_ITS_ORIGIN) {
            return null;
        }
        return `${parsed.pathname}${parsed.search}`;
    } catch {
        return null;
    }
}

async function readStreamWithLimit(response: Response, maxBytes: number): Promise<Uint8Array | null> {
    if (!response.body) {
        const buffer = new Uint8Array(await response.arrayBuffer());
        return buffer.byteLength > maxBytes ? null : buffer;
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;

    try {
        while (true) {
            const {done, value} = await reader.read();
            if (done) break;
            if (!value) continue;
            total += value.byteLength;
            if (total > maxBytes) {
                await reader.cancel().catch(() => undefined);
                return null;
            }
            chunks.push(value);
        }
    } catch (err) {
        await reader.cancel().catch(() => undefined);
        throw err;
    }

    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return merged;
}

export async function GET(request: NextRequest) {
    const safePath = sanitizeAssetPath(request.nextUrl.searchParams.get("path"));
    if (!safePath) {
        return NextResponse.json({error: "Invalid notice asset path"}, {status: 400});
    }

    try {
        const upstreamRes = await fetch(`${WONJU_ITS_ORIGIN}${safePath}`, {
            headers: {
                "User-Agent": "Mozilla/5.0 (compatible; wBus/2.0)",
                Accept: "image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5",
            },
            signal: AbortSignal.timeout(10_000),
            redirect: "error",
        });

        if (!upstreamRes.ok) {
            return NextResponse.json(
                {error: `Upstream returned ${upstreamRes.status}`},
                {status: upstreamRes.status === 404 ? 404 : 502}
            );
        }

        const contentType = (upstreamRes.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
        if (!ALLOWED_IMAGE_TYPES.has(contentType)) {
            await upstreamRes.body?.cancel().catch(() => undefined);
            return NextResponse.json({error: "Unsupported asset media type"}, {status: 415});
        }

        const contentLengthHeader = upstreamRes.headers.get("content-length");
        if (contentLengthHeader) {
            const declaredLength = Number(contentLengthHeader);
            if (Number.isFinite(declaredLength) && declaredLength > MAX_IMAGE_BYTES) {
                await upstreamRes.body?.cancel().catch(() => undefined);
                return NextResponse.json({error: "Asset too large"}, {status: 413});
            }
        }

        const bytes = await readStreamWithLimit(upstreamRes, MAX_IMAGE_BYTES);
        if (!bytes) {
            return NextResponse.json({error: "Asset too large"}, {status: 413});
        }

        const responseBody = new Uint8Array(bytes.byteLength);
        responseBody.set(bytes);

        return new NextResponse(responseBody.buffer, {
            status: 200,
            headers: {
                "Content-Type": contentType === "image/jpg" ? "image/jpeg" : contentType,
                "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
                "X-Content-Type-Options": "nosniff",
                "Content-Security-Policy": "sandbox; default-src 'none'",
            },
        });
    } catch {
        return NextResponse.json({error: "Failed to fetch notice asset"}, {status: 502});
    }
}
