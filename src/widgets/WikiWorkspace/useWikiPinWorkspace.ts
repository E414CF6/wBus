"use client";

import {useCallback, useEffect, useState} from "react";
import {useSearchParams} from "next/navigation";
import {
    updateWikiPagePin,
    useWikiNickname,
    WikiApiError,
    type WikiPageDocument,
    type WikiPageSummary,
    type WikiPinColor,
} from "@entities/wiki";
import type {WikiFormDraft} from "@features/wiki";
import {UI_TEXT} from "@shared/config/locale";
import {useAppMapContext} from "@shared/context/AppMapContext";
import {useAppSettings} from "@shared/context/AppSettingsContext";
import {useMapUIActions} from "@shared/context/MapUIContext";
import type {WikiModalMode} from "./WikiPinModal";

export interface ActiveWikiModalState {
    slug: string;
    mode: WikiModalMode;
    draft?: Partial<WikiFormDraft> | null;
}

export interface MovingPinTarget {
    slug: string;
    title: string;
    version: number;
    pinColor: WikiPinColor;
}

export interface EditingPickTarget {
    slug: string;
    draft: WikiFormDraft;
}

export interface PinContextMenuState {
    page: WikiPageSummary;
    position: { x: number; y: number };
}

export interface CreateWikiDraftState {
    lat?: number;
    lng?: number;
    slug?: string;
    draft?: Partial<WikiFormDraft>;
}

export interface UseWikiPinWorkspaceOptions {
    currentCityLat: number;
    currentCityLng: number;
    onSwitchToMap: () => void;
    onCloseScheduleModal: () => void;
    onClearSelectedPoi: () => void;
    onRequestCenterMap: (coords: { lat: number; lng: number }) => void;
}

export function useWikiPinWorkspace({
                                        currentCityLat,
                                        currentCityLng,
                                        onSwitchToMap,
                                        onCloseScheduleModal,
                                        onClearSelectedPoi,
                                        onRequestCenterMap,
                                    }: UseWikiPinWorkspaceOptions) {
    const {map} = useAppMapContext();
    const {settings, updateSettings} = useAppSettings();
    const {closeAllMapOverlays} = useMapUIActions();
    const {storedNickname} = useWikiNickname();

    const searchParams = useSearchParams();
    const initialQueryWiki = searchParams.get("wiki")?.trim() || null;

    const [activeWikiModal, setActiveWikiModal] = useState<ActiveWikiModalState | null>(
        () => (initialQueryWiki ? {slug: initialQueryWiki, mode: "read"} : null)
    );
    const [prevQueryWiki, setPrevQueryWiki] = useState<string | null>(initialQueryWiki);
    if (initialQueryWiki !== prevQueryWiki) {
        setPrevQueryWiki(initialQueryWiki);
        if (initialQueryWiki) {
            setActiveWikiModal({slug: initialQueryWiki, mode: "read"});
        }
    }

    // Clear ?wiki= query param after closing the modal so page reload does not re-open it
    useEffect(() => {
        if (activeWikiModal !== null || typeof window === "undefined") return;
        const url = new URL(window.location.href);
        if (!url.searchParams.has("wiki")) return;
        const timer = window.setTimeout(() => {
            try {
                const latest = new URL(window.location.href);
                if (latest.searchParams.has("wiki")) {
                    latest.searchParams.delete("wiki");
                    window.history.replaceState(
                        window.history.state,
                        "",
                        latest.pathname + latest.search + latest.hash
                    );
                }
            } catch {
                // Ignore
            }
        }, 50);
        return () => window.clearTimeout(timer);
    }, [activeWikiModal]);

    const [isWikiPinListOpen, setIsWikiPinListOpen] = useState(false);
    const [pendingPinCoords, setPendingPinCoords] = useState<{ lat: number; lng: number } | null>(null);
    const [movingPinTarget, setMovingPinTarget] = useState<MovingPinTarget | null>(null);
    const [editingPickTarget, setEditingPickTarget] = useState<EditingPickTarget | null>(null);
    const [pendingCreateFormDraft, setPendingCreateFormDraft] = useState<Partial<WikiFormDraft> | null>(null);
    const [pinContextMenu, setPinContextMenu] = useState<PinContextMenuState | null>(null);
    const [isUpdatingPinMeta, setIsUpdatingPinMeta] = useState(false);
    const [pinActionError, setPinActionError] = useState<string | null>(null);
    const [createWikiDraft, setCreateWikiDraft] = useState<CreateWikiDraftState | null>(null);

    const isPinPlacementMode = pendingPinCoords !== null;

    const closeMapPopupsForWiki = useCallback(() => {
        closeAllMapOverlays();
        onClearSelectedPoi();
        setPinContextMenu(null);
        setPinActionError(null);
    }, [closeAllMapOverlays, onClearSelectedPoi]);

    const handleOpenWikiPinList = useCallback(() => {
        closeAllMapOverlays();
        setIsWikiPinListOpen(true);
    }, [closeAllMapOverlays]);

    const handleStartAddWikiPin = useCallback(() => {
        closeMapPopupsForWiki();
        onSwitchToMap();
        setMovingPinTarget(null);
        setEditingPickTarget(null);
        setPendingCreateFormDraft(null);
        setIsWikiPinListOpen(false);
        setActiveWikiModal(null);
        onCloseScheduleModal();
        if (!settings.showWikiPins) {
            updateSettings({showWikiPins: true});
        }
        const center = map?.getCenter();
        setPendingPinCoords({
            lat: center?.lat ?? currentCityLat,
            lng: center?.lng ?? currentCityLng,
        });
    }, [
        closeMapPopupsForWiki,
        onSwitchToMap,
        onCloseScheduleModal,
        map,
        currentCityLat,
        currentCityLng,
        settings.showWikiPins,
        updateSettings,
    ]);

    const handleStartMovePin = useCallback(
        (target: {
            slug: string;
            title: string;
            version: number;
            pinColor: WikiPinColor;
            lat?: number | null;
            lng?: number | null;
        }) => {
            closeMapPopupsForWiki();
            onSwitchToMap();
            setEditingPickTarget(null);
            setPendingCreateFormDraft(null);
            setIsWikiPinListOpen(false);
            setActiveWikiModal(null);
            onCloseScheduleModal();
            if (!settings.showWikiPins) {
                updateSettings({showWikiPins: true});
            }
            const center = map?.getCenter();
            setMovingPinTarget({
                slug: target.slug,
                title: target.title,
                version: target.version,
                pinColor: target.pinColor,
            });
            setPendingPinCoords({
                lat: typeof target.lat === "number" ? target.lat : (center?.lat ?? currentCityLat),
                lng: typeof target.lng === "number" ? target.lng : (center?.lng ?? currentCityLng),
            });
        },
        [
            closeMapPopupsForWiki,
            onSwitchToMap,
            onCloseScheduleModal,
            map,
            currentCityLat,
            currentCityLng,
            settings.showWikiPins,
            updateSettings,
        ],
    );

    const handleStartPickLocationInEditor = useCallback(
        (slug: string, draft: WikiFormDraft) => {
            closeMapPopupsForWiki();
            onSwitchToMap();
            setMovingPinTarget(null);
            setPendingCreateFormDraft(null);
            setActiveWikiModal(null);
            if (!settings.showWikiPins) {
                updateSettings({showWikiPins: true});
            }
            const center = map?.getCenter();
            setEditingPickTarget({slug, draft});
            setPendingPinCoords({
                lat: typeof draft.lat === "number" ? draft.lat : (center?.lat ?? currentCityLat),
                lng: typeof draft.lng === "number" ? draft.lng : (center?.lng ?? currentCityLng),
            });
        },
        [
            closeMapPopupsForWiki,
            onSwitchToMap,
            map,
            currentCityLat,
            currentCityLng,
            settings.showWikiPins,
            updateSettings,
        ],
    );

    const handleChangePinColor = useCallback(
        async (page: WikiPageSummary, nextColor: WikiPinColor) => {
            if (isUpdatingPinMeta || page.pinColor === nextColor) return;
            setIsUpdatingPinMeta(true);
            setPinActionError(null);
            try {
                const updated = await updateWikiPagePin(page.slug, {
                    baseVersion: page.version,
                    pinColor: nextColor,
                    nickname: storedNickname,
                });
                if (updated) {
                    setPinContextMenu((prev) =>
                        prev && prev.page.slug === page.slug
                            ? {
                                ...prev,
                                page: {
                                    ...prev.page,
                                    version: updated.version,
                                    pinColor: updated.pinColor,
                                },
                            }
                            : prev,
                    );
                }
            } catch (err) {
                if (err instanceof WikiApiError) {
                    setPinActionError(
                        err.message || UI_TEXT.WIKI.PIN_ACTIONS.COLOR_CHANGE_FAILED_STATUS(err.status)
                    );
                } else {
                    setPinActionError(
                        err instanceof Error ? err.message : UI_TEXT.WIKI.PIN_ACTIONS.COLOR_CHANGE_ERROR
                    );
                }
            } finally {
                setIsUpdatingPinMeta(false);
            }
        },
        [isUpdatingPinMeta, storedNickname],
    );

    const handleConfirmPinLocation = useCallback(async () => {
        if (!pendingPinCoords) return;

        if (movingPinTarget) {
            if (isUpdatingPinMeta) return;
            setIsUpdatingPinMeta(true);
            setPinActionError(null);
            try {
                await updateWikiPagePin(movingPinTarget.slug, {
                    baseVersion: movingPinTarget.version,
                    lat: pendingPinCoords.lat,
                    lng: pendingPinCoords.lng,
                    nickname: storedNickname,
                });
                setMovingPinTarget(null);
                setPendingPinCoords(null);
            } catch (err) {
                if (err instanceof WikiApiError) {
                    setPinActionError(
                        err.message || UI_TEXT.WIKI.PIN_ACTIONS.MOVE_FAILED_STATUS(err.status)
                    );
                } else {
                    setPinActionError(
                        err instanceof Error ? err.message : UI_TEXT.WIKI.PIN_ACTIONS.MOVE_ERROR
                    );
                }
            } finally {
                setIsUpdatingPinMeta(false);
            }
            return;
        }

        if (editingPickTarget) {
            const target = editingPickTarget;
            setEditingPickTarget(null);
            setPendingPinCoords(null);
            setActiveWikiModal({
                slug: target.slug,
                mode: "edit",
                draft: {
                    ...target.draft,
                    lat: pendingPinCoords.lat,
                    lng: pendingPinCoords.lng,
                },
            });
            return;
        }

        const preservedDraft = pendingCreateFormDraft;
        setPendingCreateFormDraft(null);
        setCreateWikiDraft({
            lat: pendingPinCoords.lat,
            lng: pendingPinCoords.lng,
            ...(preservedDraft ? {draft: preservedDraft} : {}),
        });
        setPendingPinCoords(null);
    }, [
        pendingPinCoords,
        movingPinTarget,
        editingPickTarget,
        pendingCreateFormDraft,
        isUpdatingPinMeta,
        storedNickname,
    ]);

    const handleCancelPinPlacement = useCallback(() => {
        if (editingPickTarget) {
            const target = editingPickTarget;
            setEditingPickTarget(null);
            setPendingPinCoords(null);
            setActiveWikiModal({
                slug: target.slug,
                mode: "edit",
                draft: target.draft,
            });
            return;
        }
        setPendingPinCoords(null);
        setMovingPinTarget(null);
        setPendingCreateFormDraft(null);
    }, [editingPickTarget]);

    const handleWikiCreated = useCallback(
        (created: WikiPageDocument) => {
            setCreateWikiDraft(null);
            if (map && typeof created.lat === "number" && typeof created.lng === "number") {
                map.flyTo({
                    center: [created.lng, created.lat],
                    zoom: Math.max(map.getZoom(), 15.5),
                    duration: 650,
                });
            }
            setActiveWikiModal({slug: created.slug, mode: "read"});
        },
        [map]
    );

    const handleViewDocOnMap = useCallback(
        (doc: WikiPageDocument) => {
            onSwitchToMap();
            if (typeof doc.lat === "number" && typeof doc.lng === "number") {
                onRequestCenterMap({lat: doc.lat, lng: doc.lng});
            }
        },
        [onSwitchToMap, onRequestCenterMap]
    );

    const handleCreateNewFromSlug = useCallback(
        (missingSlug: string) => {
            const center = map?.getCenter();
            setActiveWikiModal(null);
            setCreateWikiDraft({
                slug: missingSlug,
                lat: center?.lat ?? currentCityLat,
                lng: center?.lng ?? currentCityLng,
            });
        },
        [map, currentCityLat, currentCityLng]
    );

    const handleRepickCreateLocation = useCallback(
        (draft: WikiFormDraft) => {
            const fallbackLat = draft.lat ?? createWikiDraft?.lat ?? currentCityLat;
            const fallbackLng = draft.lng ?? createWikiDraft?.lng ?? currentCityLng;
            setPendingCreateFormDraft(draft);
            setCreateWikiDraft(null);
            setPendingPinCoords({lat: fallbackLat, lng: fallbackLng});
        },
        [createWikiDraft?.lat, createWikiDraft?.lng, currentCityLat, currentCityLng]
    );

    const handleCloseCreateModal = useCallback(() => {
        setCreateWikiDraft(null);
        setPendingCreateFormDraft(null);
    }, []);

    // Allow Escape key to exit wiki pin placement mode
    useEffect(() => {
        if (!isPinPlacementMode) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                handleCancelPinPlacement();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isPinPlacementMode, handleCancelPinPlacement]);

    return {
        activeWikiModal,
        setActiveWikiModal,
        isWikiPinListOpen,
        setIsWikiPinListOpen,
        pendingPinCoords,
        setPendingPinCoords,
        movingPinTarget,
        editingPickTarget,
        pinContextMenu,
        setPinContextMenu,
        isUpdatingPinMeta,
        pinActionError,
        setPinActionError,
        createWikiDraft,
        setCreateWikiDraft,
        isPinPlacementMode,
        handleOpenWikiPinList,
        handleStartAddWikiPin,
        handleStartMovePin,
        handleStartPickLocationInEditor,
        handleChangePinColor,
        handleConfirmPinLocation,
        handleCancelPinPlacement,
        handleWikiCreated,
        handleViewDocOnMap,
        handleCreateNewFromSlug,
        handleRepickCreateLocation,
        handleCloseCreateModal,
    };
}

export type WikiPinWorkspaceController = ReturnType<typeof useWikiPinWorkspace>;
