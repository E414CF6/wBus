"use client";

import React from "react";
import Link from "next/link";

import {UI_TEXT} from "@shared/config/locale";

export interface FooterProps {
    /** @deprecated Kept optional for caller compatibility */
    isCampusPage?: boolean;
    /** Optional client-side handler when clicking the Live Map link from an embedded view */
    onMapClick?: () => void;
}

export function Footer({onMapClick}: FooterProps) {
    return (
        <footer className="text-center py-6 text-xs text-slate-400 dark:text-slate-500 font-medium">
            <div className="flex flex-wrap items-center justify-center gap-2.5 text-[11px] sm:text-xs">
                {UI_TEXT.FOOTER.LINKS.map((link) => (
                    <React.Fragment key={link.label}>
                        {link.href === "/" && onMapClick ? (
                            <button
                                type="button"
                                onClick={onMapClick}
                                className="hover:text-slate-700 dark:hover:text-slate-200 transition-colors font-bold underline underline-offset-4 cursor-pointer"
                            >
                                {link.label}
                            </button>
                        ) : (
                            <Link
                                href={link.href}
                                className="hover:text-slate-700 dark:hover:text-slate-200 transition-colors font-bold underline underline-offset-4"
                            >
                                {link.label}
                            </Link>
                        )}
                        <span className="text-slate-300 dark:text-slate-700 font-normal">|</span>
                    </React.Fragment>
                ))}
                <span>{UI_TEXT.FOOTER.COPYRIGHT}</span>
            </div>
        </footer>
    );
}
