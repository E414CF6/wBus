"use client";

import React from "react";
import {Check} from "lucide-react";
import {
    resolveWikiPinTheme,
    WIKI_PIN_COLOR_OPTIONS,
    type WikiPinColor,
} from "@entities/wiki/pinColors";
import {UI_TEXT} from "@shared/config/locale";

export interface WikiPinColorSelectorProps {
    id?: string;
    value: WikiPinColor;
    onChange: (next: WikiPinColor) => void;
}

export const WikiPinColorSelector: React.FC<WikiPinColorSelectorProps> = ({
                                                                              id = "wiki-pin-color",
                                                                              value,
                                                                              onChange,
                                                                          }) => {
    const activeTheme = resolveWikiPinTheme(value);

    return (
        <div>
            <span
                id={`${id}-label`}
                className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1.5"
            >
                {UI_TEXT.WIKI.PIN_COLOR_SELECTOR.LABEL_FORMAT(activeTheme.label)}
            </span>
            <div
                role="radiogroup"
                aria-labelledby={`${id}-label`}
                className="flex flex-wrap items-center gap-2 py-1"
            >
                {WIKI_PIN_COLOR_OPTIONS.map((theme) => {
                    const selected = value === theme.id;
                    return (
                        <button
                            key={theme.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            aria-label={UI_TEXT.WIKI.PIN_COLOR_SELECTOR.OPTION_ARIA(theme.label)}
                            title={theme.label}
                            onClick={() => onChange(theme.id)}
                            className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform hover:scale-110 cursor-pointer ${theme.swatchClass} ${
                                selected
                                    ? "ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-900 scale-105"
                                    : "opacity-85 hover:opacity-100"
                            }`}
                        >
                            {selected && <Check className="w-3.5 h-3.5 text-white stroke-[3]"/>}
                        </button>
                    );
                })}
            </div>
        </div>
    );
};
