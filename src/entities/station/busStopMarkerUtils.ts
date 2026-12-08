import type {BusStop} from "@entities/station/types";
import {getApproxDistanceMeters} from "@shared/utils/geo";

export type LabelPlacement = "right" | "left" | "top" | "bottom";

/**
 * Normalizes a bus stop name by removing parenthesis content and terminal suffixes.
 */
export function normalizeStopName(name: string): string {
    return name
        .replace(/\s*\([^)]*\)/g, "")
        .replace(/\s*(기점|종점|차고지|승강장|회차지)$/g, "")
        .trim();
}

/**
 * Finds a paired opposite stop (e.g. across the street) based on distance,
 * matching name, or opposing direction (updowncd).
 */
export function findPairedOppositeStop(
    currentStop: BusStop,
    allStops: BusStop[],
    maxDistanceMeters = 85
): BusStop | null {
    const currentNorm = normalizeStopName(currentStop.nodenm);
    let bestMatch: BusStop | null = null;
    let minDistance = maxDistanceMeters;

    for (const other of allStops) {
        if (other.nodeid === currentStop.nodeid) continue;

        const dist = getApproxDistanceMeters(
            [currentStop.gpslati, currentStop.gpslong],
            [other.gpslati, other.gpslong]
        );
        if (dist > minDistance) continue;

        const otherNorm = normalizeStopName(other.nodenm);
        const isNameMatch = currentNorm.length >= 2 && currentNorm === otherNorm;
        const isOppositeDirection =
            currentStop.updowncd !== undefined &&
            other.updowncd !== undefined &&
            currentStop.updowncd !== other.updowncd;

        if (isNameMatch || isOppositeDirection) {
            minDistance = dist;
            bestMatch = other;
        }
    }

    return bestMatch;
}
