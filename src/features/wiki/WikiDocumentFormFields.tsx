"use client";

import React from "react";
import type {WikiPinColor} from "@entities/wiki";
import {WikiPinColorSelector} from "./WikiPinColorSelector";
import {WikiPinLocationFields} from "./WikiPinLocationFields";

export function parseWikiTagsText(tagsText: string): string[] {
    return tagsText
        .split(",")
        .map((t) => t.trim().replace(/^#+/, ""))
        .filter(Boolean)
        .slice(0, 12);
}

export function hasValidWikiCoords(lat?: number, lng?: number): boolean {
    return (
        typeof lat === "number" &&
        Number.isFinite(lat) &&
        typeof lng === "number" &&
        Number.isFinite(lng)
    );
}

export interface WikiDocumentFormFieldsProps {
    idPrefix: string;
    header?: React.ReactNode;
    title: string;
    onTitleChange: (value: string) => void;
    titleLabel: string;
    titlePlaceholder?: string;
    titleSlugHint?: string;
    subtitle: string;
    onSubtitleChange: (value: string) => void;
    subtitleLabel: string;
    subtitlePlaceholder?: string;
    tagsText: string;
    onTagsTextChange: (value: string) => void;
    tagsLabel: string;
    tagsPlaceholder: string;
    pinColor: WikiPinColor;
    onPinColorChange: (value: WikiPinColor) => void;
    lat?: number;
    lng?: number;
    onClearLocation: () => void;
    onPickOnMap?: () => void;
}

export const WikiDocumentFormFields: React.FC<WikiDocumentFormFieldsProps> = ({
                                                                                  idPrefix,
                                                                                  header,
                                                                                  title,
                                                                                  onTitleChange,
                                                                                  titleLabel,
                                                                                  titlePlaceholder,
                                                                                  titleSlugHint,
                                                                                  subtitle,
                                                                                  onSubtitleChange,
                                                                                  subtitleLabel,
                                                                                  subtitlePlaceholder,
                                                                                  tagsText,
                                                                                  onTagsTextChange,
                                                                                  tagsLabel,
                                                                                  tagsPlaceholder,
                                                                                  pinColor,
                                                                                  onPinColorChange,
                                                                                  lat,
                                                                                  lng,
                                                                                  onClearLocation,
                                                                                  onPickOnMap,
                                                                              }) => {
    return (
        <div
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/95 p-4 sm:p-5 shadow-sm space-y-4">
            {header}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                    {titleSlugHint !== undefined ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                            <label
                                htmlFor={`${idPrefix}-title`}
                                className="block text-[11px] font-bold text-slate-500 dark:text-slate-400"
                            >
                                {titleLabel}
                            </label>
                            <span
                                className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate max-w-full">
                                #{titleSlugHint}
                            </span>
                        </div>
                    ) : (
                        <label
                            htmlFor={`${idPrefix}-title`}
                            className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1"
                        >
                            {titleLabel}
                        </label>
                    )}
                    <input
                        id={`${idPrefix}-title`}
                        name="title"
                        type="text"
                        value={title}
                        onChange={(e) => onTitleChange(e.target.value)}
                        placeholder={titlePlaceholder}
                        maxLength={80}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-black text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                    />
                </div>

                <div>
                    <label
                        htmlFor={`${idPrefix}-subtitle`}
                        className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1"
                    >
                        {subtitleLabel}
                    </label>
                    <input
                        id={`${idPrefix}-subtitle`}
                        name="subtitle"
                        type="text"
                        value={subtitle}
                        onChange={(e) => onSubtitleChange(e.target.value)}
                        placeholder={subtitlePlaceholder}
                        maxLength={160}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                    />
                </div>
            </div>

            <div>
                <label
                    htmlFor={`${idPrefix}-tags`}
                    className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1"
                >
                    {tagsLabel}
                </label>
                <input
                    id={`${idPrefix}-tags`}
                    name="tags"
                    type="text"
                    value={tagsText}
                    onChange={(e) => onTagsTextChange(e.target.value)}
                    placeholder={tagsPlaceholder}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-slate-100"
                />
            </div>

            <WikiPinColorSelector
                id={`${idPrefix}-pin-color`}
                value={pinColor}
                onChange={onPinColorChange}
            />

            <WikiPinLocationFields
                lat={lat}
                lng={lng}
                onClear={onClearLocation}
                onPickOnMap={onPickOnMap}
            />
        </div>
    );
};
