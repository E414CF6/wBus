import {afterEach, describe, expect, it, vi} from "vitest";
import {parseRetryAfterMs, SharedCircuitBreaker} from "./upstreamClient";

describe("SharedCircuitBreaker & parseRetryAfterMs", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("allows only a single probe request while HALF_OPEN", () => {
        vi.useFakeTimers();
        const breaker = new SharedCircuitBreaker("TestSvc", 1, 5_000);

        breaker.recordFailure();
        expect(breaker.getState().state).toBe("OPEN");
        expect(breaker.canRequest()).toBe(false);

        vi.advanceTimersByTime(5_001);
        expect(breaker.canRequest()).toBe(true);
        expect(breaker.getState().state).toBe("HALF_OPEN");
        // Second concurrent caller must be held back until probe resolves
        expect(breaker.canRequest()).toBe(false);

        breaker.recordSuccess();
        expect(breaker.getState().state).toBe("CLOSED");
        expect(breaker.canRequest()).toBe(true);
    });

    it("parses numeric Retry-After headers and clamps to maxMs", () => {
        expect(parseRetryAfterMs("2")).toBe(2_000);
        expect(parseRetryAfterMs("60", 10_000)).toBe(10_000);
        expect(parseRetryAfterMs("invalid")).toBeNull();
        expect(parseRetryAfterMs(null)).toBeNull();
    });
});
