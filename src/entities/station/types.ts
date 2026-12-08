export type {
    StationLocation,
    BusStop,
    BusStopArrival,
    NearbyStop,
} from "@shared/types/transit";

export type FavoriteStop = {
    nodeid: string;
    nodenm: string;
    nodeno: string | number;
    gpslati: number;
    gpslong: number;
    cityCode: string;
};
