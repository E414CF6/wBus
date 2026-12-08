export type {BusItem, LiveConnectionStatus, RawCityRoute} from "@shared/types/transit";

export type BusDataError = "ERR:NONE_RUNNING" | "ERR:NETWORK" | "ERR:INVALID_ROUTE" | null;
