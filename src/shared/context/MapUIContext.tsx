"use client";

import {createContext, type ReactNode, useCallback, useContext, useMemo, useState} from "react";
import type {BusStop} from "@shared/types/transit";

export interface FocusStopOptions {
    openBusList?: boolean;
    closeBusList?: boolean;
}

export interface MapUIState {
    /** Currently focused bus stop (from map marker click, search, favorite pill, or drawer) */
    focusedStop: BusStop | null;
    /** Monotonic counter bumped on every focusStop() call so re-focusing the same stop triggers listeners */
    focusStopSeq: number;
    /** Monotonic counter bumped when the user explicitly deselects the active stop (e.g. clicking empty map) */
    deselectStopSeq: number;
    /** Currently selected live bus marker key for popup display */
    selectedBusKey: string | null;
    /** Whether the mobile bus list drawer is open */
    isMobileBusListOpen: boolean;
}

export interface MapUIActions {
    focusStop: (stop: BusStop, options?: FocusStopOptions) => void;
    clearFocusedStop: () => void;
    selectBusMarker: (busKey: string | null) => void;
    closeStopPopups: () => void;
    deselectStop: () => void;
    openBusList: () => void;
    closeBusList: () => void;
    setMobileBusListOpen: (open: boolean) => void;
    closeAllMapOverlays: () => void;
}

export type MapUIContextValue = MapUIState & MapUIActions;

const MapUIStateContext = createContext<MapUIState | undefined>(undefined);
const MapUIActionsContext = createContext<MapUIActions | undefined>(undefined);

const NOOP_ACTIONS: MapUIActions = {
    focusStop: () => undefined,
    clearFocusedStop: () => undefined,
    selectBusMarker: () => undefined,
    closeStopPopups: () => undefined,
    deselectStop: () => undefined,
    openBusList: () => undefined,
    closeBusList: () => undefined,
    setMobileBusListOpen: () => undefined,
    closeAllMapOverlays: () => undefined,
};

const DEFAULT_STATE: MapUIState = {
    focusedStop: null,
    focusStopSeq: 0,
    deselectStopSeq: 0,
    selectedBusKey: null,
    isMobileBusListOpen: false,
};

/**
 * Subscribe to typed Map UI state (focused stop, bus popup, mobile bus list drawer).
 */
export function useMapUIState(): MapUIState {
    return useContext(MapUIStateContext) ?? DEFAULT_STATE;
}

/**
 * Stable Map UI action dispatchers. Components that only trigger actions will not
 * re-render when Map UI state changes.
 */
export function useMapUIActions(): MapUIActions {
    return useContext(MapUIActionsContext) ?? NOOP_ACTIONS;
}

/**
 * Convenience hook returning both Map UI state and actions.
 */
export function useMapUI(): MapUIContextValue {
    const state = useMapUIState();
    const actions = useMapUIActions();
    return useMemo(() => ({...state, ...actions}), [state, actions]);
}

export function MapUIProvider({children}: { children: ReactNode }) {
    const [focusedStop, setFocusedStop] = useState<BusStop | null>(null);
    const [focusStopSeq, setFocusStopSeq] = useState(0);
    const [deselectStopSeq, setDeselectStopSeq] = useState(0);
    const [selectedBusKey, setSelectedBusKey] = useState<string | null>(null);
    const [isMobileBusListOpen, setIsMobileBusListOpen] = useState(false);

    const focusStop = useCallback((stop: BusStop, options?: FocusStopOptions) => {
        setSelectedBusKey(null);
        setFocusedStop({...stop});
        setFocusStopSeq((prev) => prev + 1);
        if (options?.openBusList) {
            setIsMobileBusListOpen(true);
        } else if (options?.closeBusList) {
            setIsMobileBusListOpen(false);
        }
    }, []);

    const clearFocusedStop = useCallback(() => {
        setFocusedStop(null);
    }, []);

    const selectBusMarker = useCallback((busKey: string | null) => {
        if (busKey !== null) {
            setFocusedStop(null);
        }
        setSelectedBusKey(busKey);
    }, []);

    const closeStopPopups = useCallback(() => {
        setFocusedStop(null);
        setSelectedBusKey(null);
    }, []);

    const deselectStop = useCallback(() => {
        setFocusedStop(null);
        setSelectedBusKey(null);
        setDeselectStopSeq((prev) => prev + 1);
    }, []);

    const openBusList = useCallback(() => {
        setIsMobileBusListOpen(true);
    }, []);

    const closeBusList = useCallback(() => {
        setIsMobileBusListOpen(false);
    }, []);

    const setMobileBusListOpen = useCallback((open: boolean) => {
        setIsMobileBusListOpen(open);
    }, []);

    const closeAllMapOverlays = useCallback(() => {
        setFocusedStop(null);
        setSelectedBusKey(null);
        setIsMobileBusListOpen(false);
    }, []);

    const stateValue = useMemo<MapUIState>(
        () => ({
            focusedStop,
            focusStopSeq,
            deselectStopSeq,
            selectedBusKey,
            isMobileBusListOpen,
        }),
        [focusedStop, focusStopSeq, deselectStopSeq, selectedBusKey, isMobileBusListOpen]
    );

    const actionsValue = useMemo<MapUIActions>(
        () => ({
            focusStop,
            clearFocusedStop,
            selectBusMarker,
            closeStopPopups,
            deselectStop,
            openBusList,
            closeBusList,
            setMobileBusListOpen,
            closeAllMapOverlays,
        }),
        [
            focusStop,
            clearFocusedStop,
            selectBusMarker,
            closeStopPopups,
            deselectStop,
            openBusList,
            closeBusList,
            setMobileBusListOpen,
            closeAllMapOverlays,
        ]
    );

    return (
        <MapUIActionsContext.Provider value={actionsValue}>
            <MapUIStateContext.Provider value={stateValue}>
                {children}
            </MapUIStateContext.Provider>
        </MapUIActionsContext.Provider>
    );
}
