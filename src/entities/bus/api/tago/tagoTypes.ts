import {WONJU_CITY_CODE} from "@entities/city/routeBoundary";
import type {
    BusItem,
    BusStop,
    BusStopArrival,
    RawCityRoute,
    RawNearbyStop,
} from "@shared/types/transit";

export const CITY_CODE = WONJU_CITY_CODE;

export class PublicApiError extends Error {
    status: number;
    url: string;

    constructor(message: string, status: number, url: string) {
        super(message);
        this.name = "PublicApiError";
        this.status = status;
        this.url = url;
    }
}

export interface PublicApiResponseEnvelope<T> {
    response?: {
        header?: {
            resultCode?: string | number;
            resultMsg?: string;
        };
        body?: {
            items?: {
                item?: T | T[];
            };
            totalCount?: number | string;
            numOfRows?: number | string;
            pageNo?: number | string;
        };
    };
    OpenAPI_ServiceResponse?: {
        cmmMsgHeader?: {
            errMsg?: string;
            returnReasonCode?: string | number;
        };
    };
}

export type RawBusLocation = BusItem;
export type RawBusArrival = BusStopArrival;
export type RawBusStop = BusStop;
export type {RawNearbyStop, RawCityRoute};
