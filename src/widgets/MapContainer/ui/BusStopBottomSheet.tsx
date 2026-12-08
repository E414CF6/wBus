import React from "react";
import type {BusStop} from "@entities/station/types";
import {UI_TEXT} from "@shared/config/locale";
import {BottomSheet} from "@shared/ui";
import {triggerHaptic} from "@shared/utils/haptics";
import {BusStopDetailBody, BusStopDetailHeader} from "./BusStopDetailPanel";

export interface BusStopBottomSheetProps {
    isOpen: boolean;
    stop: BusStop;
    cityCode: string;
    currentRouteName: string;
    isRouteStop: boolean;
    isFavorite: boolean;
    color: string;
    pairedOppositeStop?: BusStop | null;
    onToggleFavorite?: (stop: BusStop) => void;
    onSelectOppositeStop?: (stop: BusStop) => void;
    onSelectRoute: (route: string) => void;
    onClose: () => void;
}

export const BusStopBottomSheet: React.FC<BusStopBottomSheetProps> = ({
                                                                          isOpen,
                                                                          stop,
                                                                          cityCode,
                                                                          currentRouteName,
                                                                          isRouteStop,
                                                                          isFavorite,
                                                                          color,
                                                                          pairedOppositeStop,
                                                                          onToggleFavorite,
                                                                          onSelectOppositeStop,
                                                                          onSelectRoute,
                                                                          onClose,
                                                                      }) => {
    const handleSelectOpposite = (targetStop: BusStop) => {
        triggerHaptic("selection");
        onClose();
        onSelectOppositeStop?.(targetStop);
    };

    const headerContent = (
        <BusStopDetailHeader
            stop={stop}
            isRouteStop={isRouteStop}
            isFavorite={isFavorite}
            accentColor={color}
            variant="mobile"
            onToggleFavorite={onToggleFavorite}
            onClose={onClose}
            pairedOppositeStop={pairedOppositeStop}
            onSelectOppositeStop={onSelectOppositeStop ? handleSelectOpposite : undefined}
        />
    );

    return (
        <BottomSheet
            isOpen={isOpen}
            onClose={onClose}
            ariaLabel={UI_TEXT.STOP_POPUP.ARRIVAL_SHEET_ARIA(stop.nodenm)}
            modalId="stop-detail"
            zIndexClass="z-[120]"
            backdropZIndexClass="z-[115]"
            heightClassName="max-h-[80dvh]"
            handleContent={headerContent}
        >
            <BusStopDetailBody
                stopId={stop.nodeid}
                cityCode={cityCode}
                currentRouteName={currentRouteName}
                onRouteChange={onSelectRoute}
                variant="mobile"
            />
        </BottomSheet>
    );
};
