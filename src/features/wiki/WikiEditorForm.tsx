"use client";

import React, {useCallback, useMemo, useState} from "react";
import {
    DEFAULT_WIKI_PIN_COLOR,
    normalizeWikiSlug,
    updateWikiPage,
    useWikiNickname,
    WikiApiError,
    type WikiPageDocument,
    type WikiPinColor,
} from "@entities/wiki";
import {UI_TEXT} from "@shared/config/locale";
import {getWikiEditDraftKey, type WikiFormDraft, type WikiLocalDraft} from "./lib/wikiLocalDraft";
import {useWikiDraftPersistence, type WikiFormDraftActions} from "./lib/useWikiDraftPersistence";
import {
    hasValidWikiCoords,
    parseWikiTagsText,
    WikiDocumentFormFields,
} from "./WikiDocumentFormFields";
import {WikiDraftBanner} from "./WikiDraftBanner";
import {WikiEditMetaBar} from "./WikiEditMetaBar";
import {WikiMarkdownEditor} from "./WikiMarkdownEditor";

export interface WikiEditorFormProps {
    doc: WikiPageDocument;
    initialNickname?: string;
    initialDraft?: Partial<WikiFormDraft>;
    onSaveNickname?: (nickname: string) => void;
    onSaved: (saved: WikiPageDocument) => Promise<void> | void;
    onCancel: () => void;
    onReloadLatest: () => Promise<void>;
    onPickOnMap?: (draft: WikiFormDraft) => void;
    onDirtyChange?: (dirty: boolean) => void;
    actionsRef?: React.RefObject<WikiFormDraftActions | null>;
}

export const WikiEditorForm: React.FC<WikiEditorFormProps> = ({
                                                                  doc,
                                                                  initialNickname,
                                                                  initialDraft,
                                                                  onSaveNickname,
                                                                  onSaved,
                                                                  onCancel,
                                                                  onReloadLatest,
                                                                  onPickOnMap,
                                                                  onDirtyChange,
                                                                  actionsRef,
                                                              }) => {
    const {storedNickname, saveNickname} = useWikiNickname();
    const persistNickname = onSaveNickname ?? saveNickname;

    const [baseVersion, setBaseVersion] = useState(doc.version);
    const [title, setTitle] = useState(initialDraft?.title ?? doc.title);
    const [subtitle, setSubtitle] = useState(initialDraft?.subtitle ?? doc.subtitle);
    const [pinColor, setPinColor] = useState<WikiPinColor>(
        initialDraft?.pinColor ?? doc.pinColor ?? DEFAULT_WIKI_PIN_COLOR,
    );
    const [lat, setLat] = useState<number | undefined>(
        initialDraft && "lat" in initialDraft ? initialDraft.lat : doc.lat,
    );
    const [lng, setLng] = useState<number | undefined>(
        initialDraft && "lng" in initialDraft ? initialDraft.lng : doc.lng,
    );
    const [tagsText, setTagsText] = useState(initialDraft?.tagsText ?? doc.tags.join(", "));
    const [markdownBody, setMarkdownBody] = useState(
        initialDraft?.markdownBody ?? doc.markdownBody,
    );
    const [nickname, setNickname] = useState(initialNickname ?? storedNickname);
    const [summary, setSummary] = useState(initialDraft?.summary ?? "");
    const [honeypot, setHoneypot] = useState("");
    const [isSaving, setIsSaving] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [conflictVersion, setConflictVersion] = useState<number | null>(null);
    const [conflictDoc, setConflictDoc] = useState<WikiPageDocument | null>(null);

    const baselineDraft = useMemo<WikiFormDraft>(
        () => ({
            title: doc.title,
            subtitle: doc.subtitle,
            pinColor: doc.pinColor ?? DEFAULT_WIKI_PIN_COLOR,
            tagsText: doc.tags.join(", "),
            markdownBody: doc.markdownBody,
            lat: doc.lat,
            lng: doc.lng,
            summary: "",
        }),
        [doc],
    );

    const currentDraft = useMemo<WikiFormDraft>(
        () => ({
            title,
            subtitle,
            pinColor,
            tagsText,
            markdownBody,
            lat,
            lng,
            summary,
        }),
        [title, subtitle, pinColor, tagsText, markdownBody, lat, lng, summary],
    );

    const applyLocalDraft = useCallback((draft: WikiLocalDraft) => {
        setTitle(draft.title);
        setSubtitle(draft.subtitle);
        setPinColor(draft.pinColor);
        setTagsText(draft.tagsText);
        setMarkdownBody(draft.markdownBody);
        setLat(draft.lat);
        setLng(draft.lng);
        setSummary(draft.summary ?? "");
    }, []);

    const {
        recoverableDraft,
        draftStatusLabel,
        saveDraftNow,
        restoreDraft,
        discardDraft,
        clearDraft,
    } = useWikiDraftPersistence({
        draftKey: getWikiEditDraftKey(doc.slug),
        baselineDraft,
        currentDraft,
        baseVersion,
        skipInitialRestore: Boolean(initialDraft),
        onApplyDraft: applyLocalDraft,
        onDirtyChange,
        actionsRef,
    });

    const cleanedTags = useMemo(() => parseWikiTagsText(tagsText), [tagsText]);

    const localDraftDoc = useMemo<WikiPageDocument>(() => {
        const hasCoords = hasValidWikiCoords(lat, lng);
        return {
            ...doc,
            title: normalizeWikiSlug(title) || title,
            subtitle,
            pinColor,
            ...(hasCoords ? {lat, lng} : {lat: undefined, lng: undefined}),
            tags: cleanedTags,
            markdownBody,
        };
    }, [doc, title, subtitle, pinColor, lat, lng, cleanedTags, markdownBody]);

    const applyConflictServerDoc = useCallback(() => {
        if (!conflictDoc) return;
        setBaseVersion(conflictDoc.version);
        setTitle(conflictDoc.title);
        setSubtitle(conflictDoc.subtitle);
        setPinColor(conflictDoc.pinColor ?? DEFAULT_WIKI_PIN_COLOR);
        setLat(conflictDoc.lat);
        setLng(conflictDoc.lng);
        setTagsText(conflictDoc.tags.join(", "));
        setMarkdownBody(conflictDoc.markdownBody);
        setConflictVersion(null);
        setConflictDoc(null);
        setErrorMessage(null);
    }, [conflictDoc]);

    const submitSave = async (overrideBaseVersion?: number) => {
        if (isSaving) return;

        setIsSaving(true);
        setErrorMessage(null);
        setConflictVersion(null);
        setConflictDoc(null);

        const hasCoords = hasValidWikiCoords(lat, lng);

        try {
            const saved = await updateWikiPage(doc.slug, {
                baseVersion: overrideBaseVersion ?? baseVersion,
                title,
                subtitle,
                pinColor,
                lat: hasCoords ? lat : null,
                lng: hasCoords ? lng : null,
                tags: cleanedTags,
                markdownBody,
                nickname: nickname.trim(),
                summary: summary.trim(),
                website: honeypot,
            });

            clearDraft();
            if (nickname.trim()) {
                persistNickname(nickname.trim());
            }
            await onSaved(saved);
        } catch (err) {
            if (err instanceof WikiApiError && err.isConflict && err.currentVersion !== undefined) {
                setConflictVersion(err.currentVersion);
                setConflictDoc(err.latestDocument);
                setErrorMessage(err.message || UI_TEXT.WIKI.EDIT_FORM.CONFLICT_DEFAULT);
                return;
            }
            setErrorMessage(
                err instanceof Error ? err.message : UI_TEXT.WIKI.EDIT_FORM.SAVE_FAILED_NETWORK,
            );
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="space-y-5">
            {recoverableDraft && (
                <WikiDraftBanner
                    draft={recoverableDraft}
                    currentVersion={doc.version}
                    onRestore={restoreDraft}
                    onDiscard={discardDraft}
                />
            )}

            <WikiDocumentFormFields
                idPrefix="wiki-edit"
                header={
                    <div
                        className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                        <div>
                            <span className="text-xs font-black text-sky-700 dark:text-sky-400">
                                {UI_TEXT.WIKI.EDIT_FORM.MODE_BADGE(baseVersion)}
                            </span>
                            <h2 className="text-base font-black text-slate-900 dark:text-white mt-0.5">
                                {UI_TEXT.WIKI.EDIT_FORM.HEADING}
                            </h2>
                        </div>
                        <span
                            className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            #{normalizeWikiSlug(title) || doc.slug}
                        </span>
                    </div>
                }
                title={title}
                onTitleChange={setTitle}
                titleLabel={UI_TEXT.WIKI.EDIT_FORM.TITLE_LABEL}
                subtitle={subtitle}
                onSubtitleChange={setSubtitle}
                subtitleLabel={UI_TEXT.WIKI.EDIT_FORM.SUBTITLE_LABEL}
                tagsText={tagsText}
                onTagsTextChange={setTagsText}
                tagsLabel={UI_TEXT.WIKI.EDIT_FORM.TAGS_LABEL}
                tagsPlaceholder={UI_TEXT.WIKI.EDIT_FORM.TAGS_PLACEHOLDER}
                pinColor={pinColor}
                onPinColorChange={setPinColor}
                lat={lat}
                lng={lng}
                onClearLocation={() => {
                    setLat(undefined);
                    setLng(undefined);
                }}
                onPickOnMap={onPickOnMap ? () => onPickOnMap(currentDraft) : undefined}
            />

            <WikiMarkdownEditor
                value={markdownBody}
                onChange={setMarkdownBody}
                onSaveDraft={saveDraftNow}
                draftStatusLabel={draftStatusLabel}
            />

            <WikiEditMetaBar
                nickname={nickname}
                onNicknameChange={setNickname}
                summary={summary}
                onSummaryChange={setSummary}
                honeypot={honeypot}
                onHoneypotChange={setHoneypot}
                isSaving={isSaving}
                errorMessage={errorMessage}
                conflictVersion={conflictVersion}
                conflictDoc={conflictDoc}
                localDraftDoc={localDraftDoc}
                isProtected={Boolean(doc.isProtected)}
                onReloadLatest={async () => {
                    clearDraft();
                    await onReloadLatest();
                }}
                onApplyConflictServerDoc={applyConflictServerDoc}
                onForceOverwrite={() => {
                    if (conflictVersion) {
                        setBaseVersion(conflictVersion);
                        void submitSave(conflictVersion);
                    }
                }}
                onSaveDraft={saveDraftNow}
                onSave={() => void submitSave()}
                onCancel={onCancel}
            />
        </div>
    );
};
