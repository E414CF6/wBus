import {describe, expect, it} from "vitest";
import type {Coordinate} from "@shared/utils/geo";
import {
    CATCHUP_TAU_MS,
    CITY_BUS_BASE_VELOCITY,
    DEAD_RECKONING_CRUISE_MS,
    STATIONARY_CONFIRM_MS,
} from "./constants";
import {
    type AnimationRuntimeState,
    computeInitialSnappedState,
    resolveAnimationTiming,
    resolveImmediateSnapState,
    stepAnimationFrame,
} from "./interpolationEngine";
import {computeCumulativeDistances} from "./scalarGeometry";

describe("animation / interpolationEngine timing & snap controls", () => {
    const line: Coordinate[] = [
        [37.30, 127.90],
        [37.30, 127.92],
        [37.30, 127.94],
    ];

    describe("resolveAnimationTiming", () => {
        it("disables smooth animation when duration is 0 or negative", () => {
            const zero = resolveAnimationTiming(0, 10000);
            expect(zero.enabled).toBe(false);
            expect(zero.catchupTauMs).toBe(0);

            const neg = resolveAnimationTiming(-500, 10000);
            expect(neg.enabled).toBe(false);
        });

        it("matches calibrated defaults for default duration (4000ms) and pollingIntervalMs (10000ms)", () => {
            const defaults = resolveAnimationTiming(4000, 10000);
            expect(defaults.enabled).toBe(true);
            expect(defaults.catchupTauMs).toBe(CATCHUP_TAU_MS);
            expect(defaults.stationaryConfirmMs).toBe(STATIONARY_CONFIRM_MS);
            expect(defaults.deadReckoningCruiseMs).toBe(DEAD_RECKONING_CRUISE_MS);
        });

        it("scales catchupTauMs with duration and expands cruise/stationary windows for longer polling intervals", () => {
            const fast = resolveAnimationTiming(2000, 10000);
            const slow = resolveAnimationTiming(8000, 30000);

            expect(fast.enabled).toBe(true);
            expect(fast.catchupTauMs).toBeLessThan(CATCHUP_TAU_MS);
            expect(slow.catchupTauMs).toBeGreaterThan(CATCHUP_TAU_MS);
            expect(slow.stationaryConfirmMs).toBe(60000);
            expect(slow.deadReckoningCruiseMs).toBe(90000);
        });
    });

    describe("resolveImmediateSnapState", () => {
        it("snaps directly onto the polyline without latency forward projection", () => {
            const target: Coordinate = [37.3005, 127.91];
            const immediate = resolveImmediateSnapState(target, 45, line, {shouldSnap: true});
            const projected = computeInitialSnappedState(target, 45, line, {dataDelayMs: 12000});

            expect(immediate.position[0]).toBeCloseTo(37.30, 5);
            expect(immediate.position[1]).toBeCloseTo(127.91, 5);
            expect(projected.initialDist).toBeGreaterThan(immediate.rawDist);
        });

        it("returns raw coordinates and angle when snapping is disabled or polyline is empty", () => {
            const target: Coordinate = [37.3421, 127.9197];
            const raw = resolveImmediateSnapState(target, 123, [], {shouldSnap: true});
            expect(raw.position).toEqual(target);
            expect(raw.angle).toBe(123);
        });
    });

    describe("stepAnimationFrame timing integration", () => {
        const makeRuntime = (): AnimationRuntimeState => ({
            currentPos: [37.30, 127.90],
            currentAngle: 90,
            markerDist: 0.00174,
            targetDist: 0.00179,
            velocity: CITY_BUS_BASE_VELOCITY,
            currentVelocity: CITY_BUS_BASE_VELOCITY,
            lastFrame: 1000,
            lastDataTime: 1000,
            lastRealMoveTime: 1000,
            lastRealMoveDist: 0.001,
            prevRawDist: 0.001,
            hasData: true,
            sampleCount: 3,
            isOvershotOnData: false,
            lastDwelledStopIdx: -1,
            dwellStartTime: 0,
        });

        it("converges faster with smaller catchupTauMs than larger catchupTauMs", () => {
            const cumDist = computeCumulativeDistances(line);
            const rtFast = makeRuntime();
            const rtSlow = makeRuntime();

            stepAnimationFrame(rtFast, line, cumDist, [], 1050, {
                catchupTauMs: 170,
                deadReckoningCruiseMs: 60000,
            });
            stepAnimationFrame(rtSlow, line, cumDist, [], 1050, {
                catchupTauMs: 680,
                deadReckoningCruiseMs: 60000,
            });

            expect(rtFast.markerDist).toBeGreaterThan(rtSlow.markerDist);
        });
    });
});
