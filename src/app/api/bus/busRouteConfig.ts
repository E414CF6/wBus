export const LIVE_BUS_CACHE_OPTIONS = {
    staleWhileRevalidateSeconds: 5,
    staleIfErrorSeconds: 60,
    useDistributedCache: true,
    l2TimeoutMs: 300,
} as const;

export const LIVE_BUS_CACHE_CONTROL_HEADER =
    "public, max-age=2, s-maxage=10, stale-while-revalidate=5, stale-if-error=60";
