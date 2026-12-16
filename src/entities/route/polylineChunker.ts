/**
 * @fileoverview Resilient polyline chunking, detour filtering, and Catmull-Rom spline smoothing.
 * Designed to handle transit routes with 50~120+ stops without triggering OSRM URI length limits,
 * rate-limit bans, or all-or-nothing failures due to unmapped road stops.
 */

import {getHaversineDistanceMeters, type LngLatTuple} from "@shared/utils/geo";

function lngLatDistanceMeters(p1: LngLatTuple, p2: LngLatTuple): number {
    // getHaversineDistanceMeters expects [lat, lng], while polylineChunker operates on GeoJSON [lng, lat]
    return getHaversineDistanceMeters([p1[1], p1[0]], [p2[1], p2[0]]);
}

export function calculatePolylineMeters(coords: LngLatTuple[]): number {
    if (coords.length < 2) return 0;
    let total = 0;
    for (let i = 0; i < coords.length - 1; i++) {
        total += lngLatDistanceMeters(coords[i], coords[i + 1]);
    }
    return total;
}

/**
 * Catmull-Rom Cubic Spline interpolation between points p1 and p2,
 * using control points p0 and p3.
 */
export function interpolateCatmullRom(
    p0: LngLatTuple,
    p1: LngLatTuple,
    p2: LngLatTuple,
    p3: LngLatTuple,
    steps = 4
): LngLatTuple[] {
    const pts: LngLatTuple[] = [];
    for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const t2 = t * t;
        const t3 = t2 * t;

        const f0 = -0.5 * t3 + t2 - 0.5 * t;
        const f1 = 1.5 * t3 - 2.5 * t2 + 1.0;
        const f2 = -1.5 * t3 + 2.0 * t2 + 0.5 * t;
        const f3 = 0.5 * t3 - 0.5 * t2;

        const lng = f0 * p0[0] + f1 * p1[0] + f2 * p2[0] + f3 * p3[0];
        const lat = f0 * p0[1] + f1 * p1[1] + f2 * p2[1] + f3 * p3[1];
        pts.push([lng, lat]);
    }
    return pts;
}

/**
 * Rounds coordinates to 6 decimal places (~11cm precision) and removes consecutive duplicates
 * to keep GeoJSON/Redis/Blob payloads compact without degrading map or stop-snapping accuracy.
 */
export function normalizePolylineCoords(coords: LngLatTuple[]): LngLatTuple[] {
    if (coords.length === 0) return coords;
    const out: LngLatTuple[] = [];
    for (const pt of coords) {
        const lng = Math.round(pt[0] * 1e6) / 1e6;
        const lat = Math.round(pt[1] * 1e6) / 1e6;
        if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
        const prev = out[out.length - 1];
        if (prev && prev[0] === lng && prev[1] === lat) continue;
        out.push([lng, lat]);
    }
    return out;
}

/**
 * Generates a smooth, curved polyline through all coordinates using Catmull-Rom spline.
 * Used as a graceful fallback when OSRM cannot snap to a road (e.g. depot, bus loop, or new road).
 */
export function smoothPolylineSpline(coords: LngLatTuple[], pointsPerSegment = 4): LngLatTuple[] {
    if (coords.length < 3) return normalizePolylineCoords(coords);
    const result: LngLatTuple[] = [];
    const n = coords.length;

    for (let i = 0; i < n - 1; i++) {
        const p0 = coords[Math.max(0, i - 1)];
        const p1 = coords[i];
        const p2 = coords[i + 1];
        const p3 = coords[Math.min(n - 1, i + 2)];

        const pts = interpolateCatmullRom(p0, p1, p2, p3, pointsPerSegment);
        result.push(...pts);
    }
    result.push(coords[n - 1]);
    return normalizePolylineCoords(result);
}

/**
 * Splits a list of coordinates into overlapping sliding windows of chunkSize.
 * Each adjacent pair of chunks shares exactly 1 coordinate at the boundary to allow seamless stitching.
 */
export function chunkCoordinates(coords: LngLatTuple[], chunkSize = 18): LngLatTuple[][] {
    if (coords.length <= chunkSize) return [coords];
    const chunks: LngLatTuple[][] = [];
    let start = 0;
    while (start < coords.length - 1) {
        const end = Math.min(start + chunkSize, coords.length);
        chunks.push(coords.slice(start, end));
        if (end >= coords.length) break;
        start = end - 1; // 1-point overlap at the junction
    }
    return chunks;
}

/**
 * Detects whether an OSRM route is an unnatural car-only detour.
 * In South Korea, city buses often travel on dedicated transit malls or make bus-only turns.
 * Car routing profiles see this as forbidden and route 3~10km around an interchange.
 */
export function isExcessiveDetour(
    straightDistMeters: number,
    routedDistMeters: number,
    ratioThreshold = 2.6,
    absoluteExcessMeters = 1200
): boolean {
    if (straightDistMeters <= 0) return false;
    const excess = routedDistMeters - straightDistMeters;
    return routedDistMeters > straightDistMeters * ratioThreshold && excess > absoluteExcessMeters;
}

/**
 * Stitches together multiple polyline segments, eliminating duplicate junction coordinates.
 */
export function stitchPolylineSegments(segments: LngLatTuple[][]): LngLatTuple[] {
    if (segments.length === 0) return [];
    if (segments.length === 1) return segments[0];

    const result: LngLatTuple[] = [];

    for (const segment of segments) {
        if (segment.length === 0) continue;
        if (result.length === 0) {
            result.push(...segment);
        } else {
            const last = result[result.length - 1];
            const first = segment[0];
            const isDuplicate =
                Math.abs(last[0] - first[0]) < 1e-6 && Math.abs(last[1] - first[1]) < 1e-6;
            const startIdx = isDuplicate ? 1 : 0;
            for (let i = startIdx; i < segment.length; i++) {
                result.push(segment[i]);
            }
        }
    }

    return result;
}

export type TurningDirection = "down_to_up" | "up_to_down";

export interface StopDirectionItem {
    ud?: number;
    updowncd?: number;
    ord?: number;
    nodeord?: number;
}

/**
 * Identifies whether and where a route transitions directions at a turning point.
 * In South Korean transit routes, routes typically start at the depot/origin (down / ud=0)
 * and transition to the return leg (up / ud=1) after the turning point.
 */
export function findTurningDirection(stops: StopDirectionItem[]): TurningDirection | null {
    if (!stops || stops.length < 2) return null;
    const sorted = [...stops].sort(
        (a, b) => Number(a.nodeord ?? a.ord ?? 0) - Number(b.nodeord ?? b.ord ?? 0)
    );

    for (let i = 0; i < sorted.length - 1; i++) {
        const currUd = Number(sorted[i].updowncd ?? sorted[i].ud ?? 0);
        const nextUd = Number(sorted[i + 1].updowncd ?? sorted[i + 1].ud ?? 0);
        if (currUd === 0 && nextUd === 1) {
            return "down_to_up";
        }
        if (currUd === 1 && nextUd === 0) {
            return "up_to_down";
        }
    }
    return null;
}

/**
 * Bridges the gap at the turning point between UP and DOWN polylines.
 * Since the vehicle has passed the turning point, if transitioning from DOWN to UP,
 * the connecting segment is prepended to the UP polyline.
 * If transitioning from UP to DOWN, it is prepended to the DOWN polyline.
 */
export async function connectTurningPoint(
    upPolyline: LngLatTuple[],
    downPolyline: LngLatTuple[],
    turningDir: TurningDirection | null,
    fetchConnector: (pair: [LngLatTuple, LngLatTuple]) => Promise<LngLatTuple[] | null>
): Promise<{ upPolyline: LngLatTuple[]; downPolyline: LngLatTuple[] }> {
    if (!turningDir || upPolyline.length < 2 || downPolyline.length < 2) {
        return {upPolyline, downPolyline};
    }

    if (turningDir === "down_to_up") {
        const downLast = downPolyline[downPolyline.length - 1];
        const upFirst = upPolyline[0];
        const gap = lngLatDistanceMeters(downLast, upFirst);

        // Connect if distance between downLast and upFirst is greater than 5m and less than 15km
        if (gap > 5 && gap < 15000) {
            const routed = await fetchConnector([downLast, upFirst]);
            const connectSeg: LngLatTuple[] =
                routed && routed.length >= 2 ? [...routed] : [downLast, upFirst];

            // Normalize endpoints to guarantee exact continuity
            connectSeg[0] = downLast;
            connectSeg[connectSeg.length - 1] = upFirst;

            // Prepend the connecting segment to UP polyline (since turning point is passed)
            const newUp = stitchPolylineSegments([connectSeg, upPolyline]);
            return {
                upPolyline: newUp,
                downPolyline,
            };
        }
    } else if (turningDir === "up_to_down") {
        const upLast = upPolyline[upPolyline.length - 1];
        const downFirst = downPolyline[0];
        const gap = lngLatDistanceMeters(upLast, downFirst);

        if (gap > 5 && gap < 15000) {
            const routed = await fetchConnector([upLast, downFirst]);
            const connectSeg: LngLatTuple[] =
                routed && routed.length >= 2 ? [...routed] : [upLast, downFirst];

            connectSeg[0] = upLast;
            connectSeg[connectSeg.length - 1] = downFirst;

            // Prepend the connecting segment to DOWN polyline (since turning point is passed)
            const newDown = stitchPolylineSegments([connectSeg, downPolyline]);
            return {
                upPolyline,
                downPolyline: newDown,
            };
        }
    }

    return {upPolyline, downPolyline};
}
