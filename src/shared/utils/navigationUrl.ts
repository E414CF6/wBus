export function buildMapUrl(
    route: string | null | undefined,
    cityCode?: string,
    wikiSlug?: string | null
): string {
    const params = new URLSearchParams();
    if (cityCode) {
        params.set("cityCode", cityCode);
    }
    if (route !== null && route !== undefined && route !== "") {
        params.set("route", route);
    }
    if (wikiSlug && wikiSlug.trim()) {
        params.set("wiki", wikiSlug.trim());
    }
    const qs = params.toString();
    return qs ? `/?${qs}` : "/";
}
