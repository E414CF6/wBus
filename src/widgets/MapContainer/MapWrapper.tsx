"use client";

import React from "react";
import Map from "./Map";
import type {SelectedMapPoi} from "./lib/poiLayerUtils";

// ----------------------------------------------------------------------
// Types
// ----------------------------------------------------------------------

type MapWrapperProps = {
    /** Callback fired when the map is fully initialized */
    onReady?: () => void;
    /** When true, map clicks place a wiki pin instead of closing popups */
    isPinPlacementMode?: boolean;
    /** Callback fired when clicking the map in pin placement mode */
    onPinPlacementClick?: (coords: { lat: number; lng: number }) => void;
    /** Callback fired when clicking a base-map POI */
    onSelectMapPoi?: (poi: SelectedMapPoi) => void;
    /** Currently selected base-map POI for map highlight marker */
    selectedMapPoi?: SelectedMapPoi | null;
    /** Feature-specific layers passed as children (e.g., RouteLayer) */
    children?: React.ReactNode;
};

// ----------------------------------------------------------------------
// Component
// ----------------------------------------------------------------------

/**
 * Composition layer: wraps the generic Map shell.
 * Feature-specific layers (bus routes, etc.) are passed as children
 * to avoid cross-feature imports.
 */
const MapWrapper: React.FC<MapWrapperProps> = ({
                                                   onReady,
                                                   isPinPlacementMode,
                                                   onPinPlacementClick,
                                                   onSelectMapPoi,
                                                   selectedMapPoi,
                                                   children,
                                               }) => {
    return (
        <Map
            onReady={onReady}
            isPinPlacementMode={isPinPlacementMode}
            onPinPlacementClick={onPinPlacementClick}
            onSelectMapPoi={onSelectMapPoi}
            selectedMapPoi={selectedMapPoi}
        >
            {children}
        </Map>
    );
};

export default MapWrapper;
