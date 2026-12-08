import {afterEach, describe, expect, it, vi} from "vitest";
import {
    emitLocalStorageSync,
    readSyncedLocalStorage,
    writeSyncedLocalStorage,
} from "./useSyncedLocalStorage";

function createMockStorage(initial: Record<string, string> = {}) {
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

describe("useSyncedLocalStorage helpers", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("returns defaultValue safely when window/localStorage is unavailable (SSR)", () => {
        const result = readSyncedLocalStorage("missing-key", (raw) => (raw ? JSON.parse(raw) : []), ["fallback"]);
        expect(result).toEqual(["fallback"]);
        expect(() => emitLocalStorageSync("wbus:test-sync")).not.toThrow();
    });

    it("reads, writes, and emits sync CustomEvent in browser environment", () => {
        const {store, api} = createMockStorage();
        const dispatchEvent = vi.fn();
        vi.stubGlobal("window", {localStorage: api, dispatchEvent});

        writeSyncedLocalStorage("wbus_test_items", "wbus:test-updated", ["30", "34"]);

        expect(store.get("wbus_test_items")).toBe(JSON.stringify(["30", "34"]));
        expect(dispatchEvent).toHaveBeenCalledTimes(1);
        const dispatchedEvent = dispatchEvent.mock.calls[0][0] as CustomEvent;
        expect(dispatchedEvent.type).toBe("wbus:test-updated");

        const parsed = readSyncedLocalStorage(
            "wbus_test_items",
            (raw) => (raw ? (JSON.parse(raw) as string[]) : []),
            []
        );
        expect(parsed).toEqual(["30", "34"]);
    });

    it("falls back to defaultValue if parse throws on malformed storage content", () => {
        const {api} = createMockStorage({wbus_corrupt: "{not-json"});
        vi.stubGlobal("window", {localStorage: api});

        const parsed = readSyncedLocalStorage(
            "wbus_corrupt",
            (raw) => (raw ? JSON.parse(raw) : []),
            ["safe-default"]
        );
        expect(parsed).toEqual(["safe-default"]);
    });
});
