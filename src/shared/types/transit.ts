import type {LngLatTuple} from "@shared/utils/geo";

export type LiveConnectionStatus = "connecting" | "connected" | "fallback" | "suspended";

export interface BusItem {
    routeid?: string;
    routenm: string;
    gpslati: number;
    gpslong: number;
    vehicleno: string;
    nodenm?: string;
    nodeid?: string;
    nodeord?: number;
}

export interface StationLocation {
    gpslati: number;
    gpslong: number;
    nodenm: string;
    nodeno: string | number;
}

export interface BusStop extends StationLocation {
    nodeid: string;
    nodeord?: number;
    updowncd?: number;
}

export interface BusStopArrival {
    arrprevstationcnt: number;
    arrtime: number;
    routeid: string;
    routeno: string;
    vehicletp: string;
    nodenm?: string;
    nodeid?: string;
}

export interface NearbyStop extends BusStop {
    citycode?: string | number;
    distanceMeters?: number;
}

export interface RawNearbyStop {
    nodeid: string;
    nodenm: string;
    gpslati: number;
    gpslong: number;
    citycode?: string | number;
    nodeno?: string | number;
}

export interface RawCityRoute {
    routeid: string;
    routeno: string | number;
    routetp?: string;
    startnodenm?: string;
    endnodenm?: string;
    startvehicletime?: string | number;
    endvehicletime?: string | number;
}

export interface GeoPolyline {
    route_id: string;
    route_no: string;
    stops: {
        id: string;
        name: string;
        ord: number;
        ud: number;
        lat?: number;
        lon?: number;
        nodeno?: string | number;
    }[];
    /** Pre-assembled [lng, lat] coordinates */
    up_polyline: LngLatTuple[];
    /** Pre-assembled [lng, lat] coordinates */
    down_polyline: LngLatTuple[];
    total_dist: number;
    total_time?: number;
    source_ver?: string;
    stops_hash?: string;
    bbox?: [number, number, number, number];
    stops_count?: number;
    is_fallback?: boolean;
}
