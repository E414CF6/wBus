"use client";

import React, {useCallback, useMemo, useState} from "react";
import {
    createWikiPage,
    DEFAULT_WIKI_PIN_COLOR,
    isValidWikiSlug,
    normalizeWikiSlug,
    useWikiNickname,
    type WikiPageDocument,
    type WikiPinColor,
} from "@entities/wiki";
import {UI_TEXT} from "@shared/config/locale";
import {getWikiCreateDraftKey, type WikiFormDraft, type WikiLocalDraft} from "./lib/wikiLocalDraft";
import {useWikiDraftPersistence, type WikiFormDraftActions} from "./lib/useWikiDraftPersistence";
import {
    hasValidWikiCoords,
    parseWikiTagsText,
    WikiDocumentFormFields,
} from "./WikiDocumentFormFields";
import {WikiDraftBanner} from "./WikiDraftBanner";
import {WikiEditMetaBar} from "./WikiEditMetaBar";
import {WikiMarkdownEditor} from "./WikiMarkdownEditor";

export type {WikiFormDraft};

export interface WikiCreateFormProps {
    initialSlug?: string;
    initialLat?: number;
    initialLng?: number;
    initialPinColor?: WikiPinColor;
    initialDraft?: Partial<WikiFormDraft>;
    onCreated: (created: WikiPageDocument) => void | Promise<void>;
    onCancel: () => void;
    onPickOnMap?: (draft: WikiFormDraft) => void;
    onDirtyChange?: (dirty: boolean) => void;
    actionsRef?: React.RefObject<WikiFormDraftActions | null>;
}

const DEFAULT_MARKDOWN_TEMPLATE = UI_TEXT.WIKI.CREATE_FORM.DEFAULT_MARKDOWN_TEMPLATE;

export const WikiCreateForm: React.FC<WikiCreateFormProps> = ({
                                                                  initialSlug = "",
                                                                  initialLat,
                                                                  initialLng,
                                                                  initialPinColor = DEFAULT_WIKI_PIN_COLOR,
                                                                  initialDraft,
                                                                  onCreated,
                                                                  onCancel,
                                                                  onPickOnMap,
                                                                  onDirtyChange,
                                                                  actionsRef,
                                                              }) => {
    const {storedNickname, saveNickname} = useWikiNickname();

    const initialNormalized = normalizeWikiSlug(initialDraft?.title ?? initialSlug);
    const defaultTitle = initialNormalized || initialSlug.trim();
    const [title, setTitle] = useState(initialDraft?.title ?? defaultTitle);
    const [subtitle, setSubtitle] = useState(initialDraft?.subtitle ?? "");
    const [pinColor, setPinColor] = useState<WikiPinColor>(
        initialDraft?.pinColor ?? initialPinColor,
    );
    const [lat, setLat] = useState<number | undefined>(initialLat ?? initialDraft?.lat);
    const [lng, setLng] = useState<number | undefined>(initialLng ?? initialDraft?.lng);
    const [tagsText, setTagsText] = useState(initialDraft?.tagsText ?? "");
    const [markdownBody, setMarkdownBody] = useState(
        initialDraft?.markdownBody ?? DEFAULT_MARKDOWN_TEMPLATE,
    );
    const [nickname, setNickname] = useState(storedNickname);
    const [summary, setSummary] = useState(initialDraft?.summary ?? UI_TEXT.WIKI.CREATE_FORM.DEFAULT_SUMMARY);
    const [honeypot, setHoneypot] = useState("");
    const [isSaving, setIsSaving] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const baselineDraft = useMemo<WikiFormDraft>(
        () => ({
            title: defaultTitle,
            subtitle: "",
            pinColor: initialPinColor,
            tagsText: "",
            markdownBody: DEFAULT_MARKDOWN_TEMPLATE,
            lat: initialLat,
            lng: initialLng,
            summary: UI_TEXT.WIKI.CREATE_FORM.DEFAULT_SUMMARY,
        }),
        [defaultTitle, initialPinColor, initialLat, initialLng],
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
        if (typeof draft.lat === "number" && typeof draft.lng === "number") {
            setLat(draft.lat);
            setLng(draft.lng);
        }
        setSummary(draft.summary || UI_TEXT.WIKI.CREATE_FORM.DEFAULT_SUMMARY);
    }, []);

    const {
        recoverableDraft,
        draftStatusLabel,
        saveDraftNow,
        restoreDraft,
        discardDraft,
        clearDraft,
    } = useWikiDraftPersistence({
        draftKey: getWikiCreateDraftKey(initialSlug),
        baselineDraft,
        currentDraft,
        skipInitialRestore: Boolean(initialDraft),
        onApplyDraft: applyLocalDraft,
        onDirtyChange,
        actionsRef,
    });

    const derivedSlug = normalizeWikiSlug(title);

    const handleCreate = async () => {
        if (isSaving) return;
        if (!isValidWikiSlug(derivedSlug)) {
            setErrorMessage(UI_TEXT.WIKI.CREATE_FORM.INVALID_SLUG_ERROR);
            return;
        }

        setIsSaving(true);
        setErrorMessage(null);

        const cleanedTags = parseWikiTagsText(tagsText);
        const hasCoords = hasValidWikiCoords(lat, lng);

        try {
            const created = await createWikiPage({
                slug: derivedSlug,
                title: derivedSlug,
                subtitle: subtitle.trim(),
                pinColor,
                ...(hasCoords ? {lat, lng} : {}),
                tags: cleanedTags,
                markdownBody,
                nickname: nickname.trim(),
                summary: summary.trim() || UI_TEXT.WIKI.CREATE_FORM.DEFAULT_SUMMARY,
                website: honeypot,
            });

            clearDraft();
            if (nickname.trim()) {
                saveNickname(nickname.trim());
            }

            await onCreated(created);
        } catch (err) {
            setErrorMessage(err instanceof Error ? err.message : UI_TEXT.WIKI.CREATE_FORM.CREATE_FAILED_GENERIC);
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="space-y-5">
            {recoverableDraft && (
                <WikiDraftBanner
                    draft={recoverableDraft}
                    onRestore={restoreDraft}
                    onDiscard={discardDraft}
                />
            )}

            <WikiDocumentFormFields
                idPrefix="wiki-create"
                title={title}
                onTitleChange={setTitle}
                titleLabel={UI_TEXT.WIKI.CREATE_FORM.TITLE_LABEL}
                titlePlaceholder={UI_TEXT.WIKI.CREATE_FORM.TITLE_PLACEHOLDER}
                titleSlugHint={derivedSlug || UI_TEXT.WIKI.CREATE_FORM.TITLE_FALLBACK_SLUG}
                subtitle={subtitle}
                onSubtitleChange={setSubtitle}
                subtitleLabel={UI_TEXT.WIKI.CREATE_FORM.SUBTITLE_LABEL}
                subtitlePlaceholder={UI_TEXT.WIKI.CREATE_FORM.SUBTITLE_PLACEHOLDER}
                tagsText={tagsText}
                onTagsTextChange={setTagsText}
                tagsLabel={UI_TEXT.WIKI.CREATE_FORM.TAGS_LABEL}
                tagsPlaceholder={UI_TEXT.WIKI.CREATE_FORM.TAGS_PLACEHOLDER}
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
                saveLabel={UI_TEXT.WIKI.CREATE_FORM.SUBMIT_LABEL}
                onSaveDraft={saveDraftNow}
                onSave={() => void handleCreate()}
                onCancel={onCancel}
            />
        </div>
    );
};
