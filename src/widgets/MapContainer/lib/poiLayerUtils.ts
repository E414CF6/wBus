import type {Map as MapLibreMap} from "maplibre-gl";
import type {PoiDisplayMode} from "@shared/config/settingsCookie";
import {UI_TEXT} from "@shared/config/locale";

export const INTERACTIVE_POI_LAYER_IDS = [
    "poi_transit",
    "poi_major",
    "poi_r1",
    "poi_r7",
    "poi_r20",
    "park_label",
    "mountain_peak",
    "airport",
] as const;

export type PoiCategoryKey =
    | "transit"
    | "medical"
    | "education"
    | "civic"
    | "park"
    | "mountain"
    | "food"
    | "shopping"
    | "finance"
    | "parking_fuel"
    | "lodging"
    | "place";

export interface SelectedMapPoi {
    id: string;
    name: string;
    englishName: string | null;
    categoryKey: PoiCategoryKey;
    categoryLabel: string;
    categoryTag: string;
    rawClass: string;
    rawSubclass: string;
    elevation: string | null;
    lat: number;
    lng: number;
    layerId: string;
}

export interface PoiFeatureLike {
    id?: string | number;
    layer?: { id?: string };
    geometry?: {
        type?: string;
        coordinates?: unknown;
    } | null;
    properties?: Record<string, unknown> | null;
}

interface PoiCategoryMeta {
    key: PoiCategoryKey;
    label: string;
    tag: string;
}

const TRANSIT_CLASSES = new Set(["railway", "bus", "airport", "ferry"]);
const TRANSIT_SUBCLASSES = new Set(["subway", "tram_stop", "light_rail", "station", "halt", "bus_station"]);
const MEDICAL_CLASSES = new Set(["hospital", "doctors", "dentist", "pharmacy", "clinic"]);
const EDUCATION_CLASSES = new Set(["college", "school", "kindergarten"]);
const EDUCATION_SUBCLASSES = new Set(["university", "school", "college", "educational_institution", "research", "dormitory"]);
const CIVIC_CLASSES = new Set(["town_hall", "library", "museum", "police", "fire_station", "post", "office", "embassy", "place_of_worship", "theatre", "cinema", "art_gallery", "castle", "attraction", "theme_park", "stadium"]);
const CIVIC_SUBCLASSES = new Set(["townhall", "courthouse", "government", "community_centre"]);
const PARK_CLASSES = new Set(["park", "garden", "playground", "dog_park", "picnic_site", "campsite", "pitch", "soccer", "basketball", "tennis", "swimming_pool", "sports_centre", "zoo"]);
const FOOD_CLASSES = new Set(["cafe", "restaurant", "fast_food", "bakery", "bar", "beer"]);
const SHOPPING_CLASSES = new Set(["shop", "grocery", "convenience", "supermarket", "clothing_store", "alcohol_shop", "butcher", "music"]);
const SHOPPING_SUBCLASSES = new Set(["department_store", "mall", "convenience", "supermarket", "florist", "furniture"]);
const FINANCE_CLASSES = new Set(["bank", "atm"]);
const PARKING_FUEL_CLASSES = new Set(["parking", "fuel", "car", "bicycle_rental", "charging_station"]);
const LODGING_CLASSES = new Set(["lodging", "hotel", "hostel", "motel", "guest_house"]);

export function resolvePoiCategoryMeta(
    rawClass: string,
    rawSubclass: string,
    layerId: string,
): PoiCategoryMeta {
    const c = rawClass.toLowerCase();
    const s = rawSubclass.toLowerCase();
    const C = UI_TEXT.MAP_VIEW.POI_SHEET.CATEGORIES;

    if (layerId === "mountain_peak") {
        return {key: "mountain", label: C.MOUNTAIN, tag: "산·봉우리"};
    }
    if (layerId === "park_label" || PARK_CLASSES.has(c) || PARK_CLASSES.has(s)) {
        return {key: "park", label: C.PARK, tag: "공원"};
    }
    if (layerId === "airport" || layerId === "poi_transit" || TRANSIT_CLASSES.has(c) || TRANSIT_SUBCLASSES.has(s)) {
        return {key: "transit", label: C.TRANSIT, tag: "교통"};
    }
    if (MEDICAL_CLASSES.has(c) || MEDICAL_CLASSES.has(s)) {
        return {key: "medical", label: C.MEDICAL, tag: "병원·의료"};
    }
    if (EDUCATION_CLASSES.has(c) || EDUCATION_SUBCLASSES.has(s)) {
        return {key: "education", label: C.EDUCATION, tag: "학교·캠퍼스"};
    }
    if (FINANCE_CLASSES.has(c) || FINANCE_CLASSES.has(s)) {
        return {key: "finance", label: C.FINANCE, tag: "금융"};
    }
    if (PARKING_FUEL_CLASSES.has(c) || PARKING_FUEL_CLASSES.has(s)) {
        return {key: "parking_fuel", label: C.PARKING_FUEL, tag: "주차·주유"};
    }
    if (FOOD_CLASSES.has(c) || FOOD_CLASSES.has(s)) {
        return {key: "food", label: C.FOOD, tag: "카페·음식"};
    }
    if (SHOPPING_CLASSES.has(c) || SHOPPING_SUBCLASSES.has(s)) {
        return {key: "shopping", label: C.SHOPPING, tag: "편의·쇼핑"};
    }
    if (CIVIC_CLASSES.has(c) || CIVIC_SUBCLASSES.has(s)) {
        return {key: "civic", label: C.CIVIC, tag: "공공·문화"};
    }
    if (LODGING_CLASSES.has(c) || LODGING_CLASSES.has(s)) {
        return {key: "lodging", label: C.LODGING, tag: "숙박"};
    }
    return {key: "place", label: C.PLACE, tag: "장소"};
}

function readNonEmptyString(val: unknown): string | null {
    if (typeof val !== "string") return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
}

function extractPointCoordinates(
    geometry: PoiFeatureLike["geometry"],
    fallback: { lat: number; lng: number },
): { lat: number; lng: number } {
    if (geometry?.type === "Point" && Array.isArray(geometry.coordinates) && geometry.coordinates.length >= 2) {
        const lng = Number(geometry.coordinates[0]);
        const lat = Number(geometry.coordinates[1]);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
            return {lat, lng};
        }
    }
    if (
        geometry?.type === "MultiPoint" &&
        Array.isArray(geometry.coordinates) &&
        Array.isArray(geometry.coordinates[0]) &&
        geometry.coordinates[0].length >= 2
    ) {
        const lng = Number(geometry.coordinates[0][0]);
        const lat = Number(geometry.coordinates[0][1]);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
            return {lat, lng};
        }
    }
    return fallback;
}

/**
 * Extracts normalized POI metadata from a rendered MapLibre vector feature.
 * Returns null if the feature has no displayable name.
 */
export function extractMapPoiFromFeature(
    feature: PoiFeatureLike | null | undefined,
    fallbackLngLat: { lat: number; lng: number },
): SelectedMapPoi | null {
    if (!feature) return null;
    const props = feature.properties ?? {};
    const layerId = feature.layer?.id ?? "";

    const nameKo = readNonEmptyString(props["name:ko"]);
    const nameNonLatin = readNonEmptyString(props["name:nonlatin"]);
    const nameEn = readNonEmptyString(props["name_en"]);
    const nameFallback = readNonEmptyString(props["name"]);

    const name = nameKo ?? nameNonLatin ?? nameEn ?? nameFallback;
    if (!name) return null;

    const englishName = nameEn && nameEn !== name ? nameEn : null;
    const rawClass = readNonEmptyString(props["class"]) ?? "";
    const rawSubclass = readNonEmptyString(props["subclass"]) ?? "";
    const eleRaw = props["ele"];
    const elevation =
        typeof eleRaw === "number" && Number.isFinite(eleRaw)
            ? String(Math.round(eleRaw))
            : readNonEmptyString(eleRaw);

    const {lat, lng} = extractPointCoordinates(feature.geometry, fallbackLngLat);
    const category = resolvePoiCategoryMeta(rawClass, rawSubclass, layerId);
    const id =
        feature.id !== undefined && feature.id !== null
            ? `${layerId}:${String(feature.id)}`
            : `${layerId}:${name}:${lat.toFixed(5)},${lng.toFixed(5)}`;

    return {
        id,
        name,
        englishName,
        categoryKey: category.key,
        categoryLabel: category.label,
        categoryTag: category.tag,
        rawClass,
        rawSubclass,
        elevation,
        lat,
        lng,
        layerId,
    };
}

/**
 * Returns only the interactive POI layer IDs currently present on the active MapLibre style.
 */
export function getExistingInteractivePoiLayers(map: MapLibreMap | null | undefined): string[] {
    if (!map) return [];
    const available: string[] = [];
    for (const layerId of INTERACTIVE_POI_LAYER_IDS) {
        try {
            if (map.getLayer(layerId)) {
                available.push(layerId);
            }
        } catch {
            // Ignore style-not-ready errors
        }
    }
    return available;
}

/**
 * Checks whether any rendered feature from the provided layer IDs exists at the screen point.
 */
export function isLayerGroupHit(
    map: MapLibreMap | null | undefined,
    point: { x: number; y: number },
    layerIds: readonly string[],
): boolean {
    if (!map || layerIds.length === 0) return false;
    const existingLayers: string[] = [];
    for (const id of layerIds) {
        try {
            if (map.getLayer(id)) {
                existingLayers.push(id);
            }
        } catch {
            // Ignore style-not-ready errors
        }
    }
    if (existingLayers.length === 0) return false;
    return map.queryRenderedFeatures([point.x, point.y], {layers: existingLayers}).length > 0;
}

function setLayerVisibilitySafe(map: MapLibreMap, layerId: string, visible: boolean): void {
    try {
        if (!map.getLayer(layerId)) return;
        map.setLayoutProperty(layerId, "visibility", visible ? "visible" : "none");
    } catch {
        // Ignore transient style errors
    }
}

function setLayerZoomSafe(map: MapLibreMap, layerId: string, minzoom: number, maxzoom: number): void {
    try {
        if (!map.getLayer(layerId)) return;
        map.setLayerZoomRange(layerId, minzoom, maxzoom);
    } catch {
        // Ignore transient style errors
    }
}

/**
 * Synchronizes MapLibre base style layers (POI density tiers, house numbers, and 3D buildings)
 * with the user's AppSettings preferences.
 */
export function applyMapDetailSettings(
    map: MapLibreMap | null | undefined,
    options: { poiDisplayMode: PoiDisplayMode; show3dBuildings: boolean },
): void {
    if (!map) return;
    const {poiDisplayMode, show3dBuildings} = options;

    if (poiDisplayMode === "essential") {
        setLayerVisibilitySafe(map, "poi_transit", true);
        setLayerZoomSafe(map, "poi_transit", 11.5, 24);
        setLayerVisibilitySafe(map, "poi_major", true);
        setLayerZoomSafe(map, "poi_major", 12.5, 24);
        setLayerVisibilitySafe(map, "poi_r1", false);
        setLayerVisibilitySafe(map, "poi_r7", false);
        setLayerVisibilitySafe(map, "poi_r20", false);
        setLayerVisibilitySafe(map, "housenumber", false);
    } else if (poiDisplayMode === "standard") {
        setLayerVisibilitySafe(map, "poi_transit", true);
        setLayerZoomSafe(map, "poi_transit", 12, 24);
        setLayerVisibilitySafe(map, "poi_major", true);
        setLayerZoomSafe(map, "poi_major", 13.2, 24);
        setLayerVisibilitySafe(map, "poi_r1", true);
        setLayerZoomSafe(map, "poi_r1", 14.0, 24);
        setLayerVisibilitySafe(map, "poi_r7", true);
        setLayerZoomSafe(map, "poi_r7", 14.8, 24);
        setLayerVisibilitySafe(map, "poi_r20", false);
        setLayerVisibilitySafe(map, "housenumber", false);
    } else {
        setLayerVisibilitySafe(map, "poi_transit", true);
        setLayerZoomSafe(map, "poi_transit", 11.5, 24);
        setLayerVisibilitySafe(map, "poi_major", true);
        setLayerZoomSafe(map, "poi_major", 12.5, 24);
        setLayerVisibilitySafe(map, "poi_r1", true);
        setLayerZoomSafe(map, "poi_r1", 13.3, 24);
        setLayerVisibilitySafe(map, "poi_r7", true);
        setLayerZoomSafe(map, "poi_r7", 14.0, 24);
        setLayerVisibilitySafe(map, "poi_r20", true);
        setLayerZoomSafe(map, "poi_r20", 15.0, 24);
        setLayerVisibilitySafe(map, "housenumber", true);
        setLayerZoomSafe(map, "housenumber", 16.8, 24);
    }

    setLayerVisibilitySafe(map, "building-3d", show3dBuildings);
    setLayerZoomSafe(map, "building", 13, show3dBuildings ? 15.5 : 24);
}
