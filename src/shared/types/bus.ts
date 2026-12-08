export type {LiveConnectionStatus} from "./transit";

export interface ApiResponse<T = unknown, M = unknown> {
    success: boolean;
    refreshed?: boolean;
    message?: string;
    data?: T;
    meta?: M;
    error?: string;
    elapsedMs?: number;
}

