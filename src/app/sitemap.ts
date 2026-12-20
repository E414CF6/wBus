import type {MetadataRoute} from "next";
import {listWikiPages} from "@entities/wiki/server";
import {SITE_CONFIG} from "@shared/config/env";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 100;
const MAX_SITEMAP_PAGES = 10;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const baseUrl = SITE_CONFIG.METADATA.BASE_URL;
    const lastModified = new Date();
    const wikiEntries: MetadataRoute.Sitemap = [];

    try {
        for (let page = 0; page < MAX_SITEMAP_PAGES; page++) {
            const index = await listWikiPages({limit: PAGE_SIZE, offset: page * PAGE_SIZE});
            for (const item of index.pages) {
                wikiEntries.push({
                    url: `${baseUrl}/?wiki=${encodeURIComponent(item.slug)}`,
                    lastModified: new Date(item.updatedAt),
                    changeFrequency: "daily" as const,
                    priority: 0.8,
                });
            }
            if (!index.hasMore || index.pages.length === 0) {
                break;
            }
        }
    } catch {
        // Return static entries cleanly when DB is unavailable
    }

    return [
        {
            url: baseUrl,
            lastModified,
            changeFrequency: "hourly",
            priority: 1.0,
        },
        ...wikiEntries,
        {
            url: `${baseUrl}/privacy`,
            lastModified,
            changeFrequency: "monthly",
            priority: 0.3,
        },
        {
            url: `${baseUrl}/terms`,
            lastModified,
            changeFrequency: "monthly",
            priority: 0.3,
        },
    ];
}
