import {describe, expect, it} from "vitest";
import {extractMapPoiFromFeature, resolvePoiCategoryMeta} from "./poiLayerUtils";

describe("poiLayerUtils", () => {
    describe("resolvePoiCategoryMeta", () => {
        it("classifies transit, mountain peaks, and parks accurately", () => {
            expect(resolvePoiCategoryMeta("railway", "subway", "poi_transit").key).toBe("transit");
            expect(resolvePoiCategoryMeta("", "", "mountain_peak").key).toBe("mountain");
            expect(resolvePoiCategoryMeta("park", "", "park_label").key).toBe("park");
        });

        it("classifies medical, education, food, shopping, and civic subclasses", () => {
            expect(resolvePoiCategoryMeta("hospital", "hospital", "poi_major").key).toBe("medical");
            expect(resolvePoiCategoryMeta("college", "university", "poi_major").key).toBe("education");
            expect(resolvePoiCategoryMeta("cafe", "", "poi_r7").key).toBe("food");
            expect(resolvePoiCategoryMeta("shop", "convenience", "poi_r7").key).toBe("shopping");
            expect(resolvePoiCategoryMeta("town_hall", "government", "poi_major").key).toBe("civic");
        });

        it("falls back to generic place for unknown classes", () => {
            expect(resolvePoiCategoryMeta("unknown_cls", "unknown_sub", "poi_r20").key).toBe("place");
        });
    });

    describe("extractMapPoiFromFeature", () => {
        it("prefers Korean name and extracts distinct English name & coordinates", () => {
            const poi = extractMapPoiFromFeature(
                {
                    id: 101,
                    layer: {id: "poi_major"},
                    geometry: {type: "Point", coordinates: [127.921, 37.342]},
                    properties: {
                        "name:ko": "원주시청",
                        name_en: "Wonju City Hall",
                        name: "원주시청",
                        class: "town_hall",
                        subclass: "townhall",
                    },
                },
                {lat: 37.0, lng: 127.0},
            );

            expect(poi).toEqual({
                id: "poi_major:101",
                name: "원주시청",
                englishName: "Wonju City Hall",
                categoryKey: "civic",
                categoryLabel: "공공·문화",
                categoryTag: "공공·문화",
                rawClass: "town_hall",
                rawSubclass: "townhall",
                elevation: null,
                lat: 37.342,
                lng: 127.921,
                layerId: "poi_major",
            });
        });

        it("extracts elevation for mountain peaks and omits redundant English name", () => {
            const poi = extractMapPoiFromFeature(
                {
                    layer: {id: "mountain_peak"},
                    geometry: {type: "MultiPoint", coordinates: [[128.05, 37.36]]},
                    properties: {
                        "name:ko": "치악산 비로봉",
                        name_en: "치악산 비로봉",
                        ele: 1288,
                    },
                },
                {lat: 37.0, lng: 127.0},
            );

            expect(poi?.name).toBe("치악산 비로봉");
            expect(poi?.englishName).toBeNull();
            expect(poi?.categoryKey).toBe("mountain");
            expect(poi?.elevation).toBe("1288");
            expect(poi?.lat).toBe(37.36);
            expect(poi?.lng).toBe(128.05);
        });

        it("returns null when feature lacks any displayable name", () => {
            const poi = extractMapPoiFromFeature(
                {
                    layer: {id: "poi_r20"},
                    geometry: {type: "Point", coordinates: [127.9, 37.3]},
                    properties: {class: "cafe"},
                },
                {lat: 37.3, lng: 127.9},
            );

            expect(poi).toBeNull();
        });
    });
});
