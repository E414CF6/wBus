import {isAdminOrCronAuthorized} from "@shared/api/adminAuth";
import {buildCacheControl} from "@shared/cache/cachePolicy";
import {type CachedData, type CacheMeta, type CacheOptions, getCachedOrFetch} from "@shared/cache/server";
import {NextResponse} from "next/server";

export interface ApiRequestContext {
    request: Request;
    url: URL;
    searchParams: URLSearchParams;
}

export interface ApiHandlerConfig<T> {
    paramKey: string;
    cacheKey: (id: string, ctx: ApiRequestContext) => string;
    fetcher: (id: string, ctx: ApiRequestContext) => Promise<T>;
    ttl: number | ((id: string, ctx: ApiRequestContext) => number);
    errorMessage: string;
    cacheControl?: string;
    resolveCacheControl?: (result: CachedData<T>) => string | undefined;
    resolveMeta?: (id: string, ctx: ApiRequestContext, result: CachedData<T>) => Partial<CacheMeta> | undefined;
    shouldCache?: (data: T) => boolean;
    cacheOptions?: Omit<CacheOptions<T>, "ttlSeconds" | "shouldCache">;
    loggerPrefix: string;
    validate?: (id: string) => boolean;
}

/**
 * Creates a Next.js GET route handler with layered caching (in-memory LRU + Edge CDN headers).
 * Use for APIs that benefit from a shared cache across instances.
 */
export function createApiHandler<T>(config: ApiHandlerConfig<T>) {
    return async function GET(request: Request, {params}: { params: Promise<Record<string, string>> }) {
        const resolvedParams = await params;
        const id = resolvedParams[config.paramKey];

        if (!id) {
            return NextResponse.json({error: `Missing parameter: ${config.paramKey}`}, {status: 400});
        }

        if (config.validate && !config.validate(id)) {
            console.warn(`[API ${config.loggerPrefix}] Invalid parameter value: "${id}"`);
            return NextResponse.json({error: `Invalid parameter: ${config.paramKey}`}, {status: 400});
        }

        try {
            const url = new URL(request.url);
            const ctx: ApiRequestContext = {request, url, searchParams: url.searchParams};
            const forceRefresh =
                ctx.searchParams.get("refresh") === "true" && isAdminOrCronAuthorized(request);
            const resolvedTtl = typeof config.ttl === "function" ? config.ttl(id, ctx) : config.ttl;
            const cacheOptions: CacheOptions<T> = {
                ttlSeconds: resolvedTtl,
                ...config.cacheOptions,
                ...(config.shouldCache ? {shouldCache: config.shouldCache} : {}),
                forceRefresh,
            };
            const result = await getCachedOrFetch<T>(config.cacheKey(id, ctx), () => config.fetcher(id, ctx), cacheOptions);

            const extraMeta = config.resolveMeta?.(id, ctx, result);
            const finalResult: CachedData<T> =
                extraMeta && result.meta
                    ? {...result, meta: {...result.meta, ...extraMeta}}
                    : result;

            const headers: Record<string, string> = {};
            const dynamicCacheControl = config.resolveCacheControl?.(finalResult);
            if (dynamicCacheControl) {
                headers["Cache-Control"] = dynamicCacheControl;
            } else if (finalResult.meta?.degraded) {
                headers["Cache-Control"] = "no-store";
            } else {
                headers["Cache-Control"] = config.cacheControl ?? buildCacheControl({
                    ttlSeconds: cacheOptions.ttlSeconds ?? resolvedTtl,
                    staleWhileRevalidateSeconds: cacheOptions.staleWhileRevalidateSeconds,
                    staleIfErrorSeconds: cacheOptions.staleIfErrorSeconds,
                });
            }
            if (finalResult.meta) {
                headers["X-Cache-Status"] = finalResult.meta.status;
                headers["X-Cache-Layer"] = finalResult.meta.layer;
                headers["X-Cache-Age-Ms"] = String(finalResult.meta.ageMs);
                if (finalResult.meta.degraded) {
                    headers["X-Cache-Degraded"] = "true";
                }

                // Server logging for request tracing
                console.log(`[API ${config.loggerPrefix}/${id}] ${finalResult.meta.status.toUpperCase()} (${finalResult.meta.layer}) - Age: ${finalResult.meta.ageMs}ms`);
            }

            return NextResponse.json(finalResult, {headers});
        } catch (err) {
            console.error(`[API ${config.loggerPrefix}/${id}]`, err);

            const details = err instanceof Error && process.env.NODE_ENV === "development" ? err.message : undefined;

            // Propagate HTTP status if the error has a status property (e.g. PublicApiError or HttpError)
            if (err && typeof err === "object" && "status" in err && typeof err.status === "number") {
                const status = err.status;
                if (status >= 400 && status < 600) {
                    const headers: Record<string, string> = {};
                    if (status === 503) {
                        headers["Retry-After"] = "15";
                    }
                    return NextResponse.json({error: config.errorMessage, ...(details ? {details} : {})}, {
                        status,
                        headers
                    });
                }
            }

            return NextResponse.json({error: config.errorMessage, ...(details ? {details} : {})}, {status: 500});
        }
    };
}
