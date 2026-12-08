import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {clearAllAppDataStorage, clearApiCacheStorage} from "./AppSettingsContext";

const {mockIdbClear, mockClearSettingsCookie} = vi.hoisted(() => ({
    mockIdbClear: vi.fn(async () => undefined),
    mockClearSettingsCookie: vi.fn(),
}));

vi.mock("@shared/cache/idbStorage", () => ({
    idbClear: mockIdbClear,
}));

vi.mock("@shared/config/settingsCookie", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@shared/config/settingsCookie")>();
    return {
        ...actual,
        clearSettingsCookie: mockClearSettingsCookie,
    };
});

function createMockLocalStorage(initial: Record<string, string>) {
    const store = new Map<string, string>(Object.entries(initial));
    return {
        store,
        api: {
            get length() {
                return store.size;
            },
            key: (idx: number) => Array.from(store.keys())[idx] ?? null,
            getItem: (k: string) => store.get(k) ?? null,
            setItem: (k: string, v: string) => {
                store.set(k, v);
            },
            removeItem: (k: string) => {
                store.delete(k);
            },
            clear: () => store.clear(),
        },
    };
}

describe("AppSettingsContext storage clearing helpers", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("clearApiCacheStorage removes cached localStorage keys and clears IndexedDB", () => {
        const {store, api} = createMockLocalStorage({
            wbus_cached_schedule_v2: "schedule",
            wbus_cache_polyline_30: "polyline",
            wbus_selected_city: "32020",
            wonju_bus_bookmarks: "[\"30\"]",
            other_app_key: "keep",
        });
        vi.stubGlobal("window", {localStorage: api});

        clearApiCacheStorage();

        expect(store.has("wbus_cached_schedule_v2")).toBe(false);
        expect(store.has("wbus_cache_polyline_30")).toBe(false);
        expect(store.get("wbus_selected_city")).toBe("32020");
        expect(store.get("wonju_bus_bookmarks")).toBe("[\"30\"]");
        expect(store.get("other_app_key")).toBe("keep");
        expect(mockIdbClear).toHaveBeenCalledTimes(1);
        expect(mockClearSettingsCookie).not.toHaveBeenCalled();
    });

    it("clearAllAppDataStorage clears settings cookie, all wbus localStorage keys, and IndexedDB", () => {
        const {store, api} = createMockLocalStorage({
            wbus_cached_schedule_v2: "schedule",
            wbus_selected_city: "32020",
            wonju_bus_bookmarks: "[\"30\"]",
            other_app_key: "keep",
        });
        vi.stubGlobal("window", {localStorage: api});

        clearAllAppDataStorage();

        expect(mockClearSettingsCookie).toHaveBeenCalledTimes(1);
        expect(store.has("wbus_cached_schedule_v2")).toBe(false);
        expect(store.has("wbus_selected_city")).toBe(false);
        expect(store.has("wonju_bus_bookmarks")).toBe(false);
        expect(store.get("other_app_key")).toBe("keep");
        expect(mockIdbClear).toHaveBeenCalledTimes(1);
    });
});
