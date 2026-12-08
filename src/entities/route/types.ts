import type {BusStop, GeoPolyline} from "@shared/types/transit";

export type {Coordinate} from "@shared/utils/geo";
export type {GeoPolyline};

// Route Info

export type RouteInfo = {
    routeName: string; vehicleRouteIds: string[];
};

export type SequenceItem = {
    nodeord: number; nodeid: string; updowncd: number;
};

export type RouteDetail = {
    routeno?: string; sequence: SequenceItem[];
};

export interface RouteVariationStop extends BusStop {
    nodeid: string;
    nodenm: string;
    nodeord: number;
    updowncd: number;
    gpslati: number;
    gpslong: number;
    nodeno: string | number;
}

export interface RouteVariation {
    routeId: string;
    label: string;
    stops: RouteVariationStop[];
    stopCount: number;
    turningStop: RouteVariationStop | null;
}

// Direction

export const Direction = {
    UP: 1, DOWN: 0,
} as const;

export type DirectionCode = (typeof Direction)[keyof typeof Direction] | null;
