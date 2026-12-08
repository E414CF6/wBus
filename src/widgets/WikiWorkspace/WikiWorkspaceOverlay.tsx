"use client";

import React from "react";
import {UI_TEXT} from "@shared/config/locale";
import type {WikiPinWorkspaceController} from "./useWikiPinWorkspace";
import {WikiCreateModal} from "./WikiCreateModal";
import {WikiPinContextMenu} from "./WikiPinContextMenu";
import {WikiPinListModal} from "./WikiPinListModal";
import {WikiPinModal} from "./WikiPinModal";

export interface WikiWorkspaceOverlayProps {
    workspace: WikiPinWorkspaceController;
    onSelectRouteFromWiki: (routeNo: string, cityCode: string) => void;
}

export const WikiWorkspaceOverlay: React.FC<WikiWorkspaceOverlayProps> = ({
                                                                              workspace,
                                                                              onSelectRouteFromWiki,
                                                                          }) => {
    const {
        activeWikiModal,
        setActiveWikiModal,
        isWikiPinListOpen,
        setIsWikiPinListOpen,
        pinContextMenu,
        setPinContextMenu,
        isUpdatingPinMeta,
        pinActionError,
        setPinActionError,
        createWikiDraft,
        handleStartAddWikiPin,
        handleStartMovePin,
        handleStartPickLocationInEditor,
        handleChangePinColor,
        handleWikiCreated,
        handleViewDocOnMap,
        handleCreateNewFromSlug,
        handleRepickCreateLocation,
        handleCloseCreateModal,
    } = workspace;

    return (
        <>
            {pinActionError && (
                <div
                    role="alert"
                    style={{top: "var(--wbus-header-bottom, 5.5rem)"}}
                    className="fixed left-1/2 -translate-x-1/2 z-[140] px-4 py-2 rounded-full bg-rose-600 text-white text-xs font-extrabold shadow-xl flex items-center gap-2 max-w-[calc(100vw-2rem)]"
                >
                    <span className="truncate">{pinActionError}</span>
                    <button
                        type="button"
                        onClick={() => setPinActionError(null)}
                        className="px-1.5 py-0.5 rounded-full bg-white/20 hover:bg-white/30 text-[10px] font-black shrink-0 cursor-pointer"
                    >
                        {UI_TEXT.COMMON.CLOSE}
                    </button>
                </div>
            )}

            <WikiPinContextMenu
                page={pinContextMenu?.page ?? null}
                position={pinContextMenu?.position ?? null}
                isUpdating={isUpdatingPinMeta}
                onClose={() => setPinContextMenu(null)}
                onRead={(slug) => setActiveWikiModal({slug, mode: "read"})}
                onEdit={(slug) => setActiveWikiModal({slug, mode: "edit"})}
                onHistory={(slug) => setActiveWikiModal({slug, mode: "history"})}
                onDiscussion={(slug) => setActiveWikiModal({slug, mode: "discussion"})}
                onMovePin={(page) => handleStartMovePin(page)}
                onChangeColor={(page, color) => void handleChangePinColor(page, color)}
            />

            {/* In-Map Wiki Pin List Modal */}
            <WikiPinListModal
                isOpen={isWikiPinListOpen}
                onClose={() => setIsWikiPinListOpen(false)}
                onStartAddPin={handleStartAddWikiPin}
                onSelectWikiPin={(slug, mode = "read") =>
                    setActiveWikiModal({slug, mode})
                }
            />

            {/* In-Map Wiki Pin Reader / Editor / History Modal */}
            <WikiPinModal
                slug={activeWikiModal?.slug ?? null}
                initialMode={activeWikiModal?.mode ?? "read"}
                initialEditDraft={activeWikiModal?.draft ?? null}
                onClose={() => setActiveWikiModal(null)}
                onSelectSlug={(nextSlug) => setActiveWikiModal({slug: nextSlug, mode: "read"})}
                onSelectRouteOnMap={onSelectRouteFromWiki}
                onViewOnMap={handleViewDocOnMap}
                onRequestMovePin={(doc) =>
                    handleStartMovePin({
                        slug: doc.slug,
                        title: doc.title,
                        version: doc.version,
                        pinColor: doc.pinColor,
                        lat: doc.lat,
                        lng: doc.lng,
                    })
                }
                onPickLocationInEditor={handleStartPickLocationInEditor}
                onCreateNewFromSlug={handleCreateNewFromSlug}
            />

            {/* In-Map New Wiki Document Creation Modal */}
            <WikiCreateModal
                isOpen={createWikiDraft !== null}
                initialSlug={createWikiDraft?.slug}
                initialLat={createWikiDraft?.lat}
                initialLng={createWikiDraft?.lng}
                initialDraft={createWikiDraft?.draft}
                onClose={handleCloseCreateModal}
                onCreated={handleWikiCreated}
                onRepickLocation={handleRepickCreateLocation}
            />
        </>
    );
};
