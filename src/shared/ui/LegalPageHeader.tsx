import React from "react";
import Link from "next/link";
import {ArrowLeft, Bus} from "lucide-react";
import {UI_TEXT} from "@shared/config/locale";

export interface LegalPageHeaderProps {
    activePage: "terms" | "privacy";
}

const L = UI_TEXT.LEGAL;

const INACTIVE_TAB_CLASS =
    "px-3 py-1 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors";

export function LegalPageHeader({activePage}: LegalPageHeaderProps) {
    const isTerms = activePage === "terms";

    return (
        <header
            className="sticky top-0 z-40 bg-white/80 dark:bg-[#090d16]/80 backdrop-blur-xl border-b border-slate-200/80 dark:border-white/10">
            <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <Link
                        href="/"
                        className="flex items-center justify-center w-9 h-9 rounded-full bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 text-slate-700 dark:text-slate-200 transition-colors"
                        aria-label={L.BACK_TO_HOME_ARIA}
                    >
                        <ArrowLeft className="w-4 h-4"/>
                    </Link>
                    <div className="flex items-center gap-2">
                        <div
                            className={`w-7 h-7 rounded-lg ${isTerms ? "bg-blue-600" : "bg-emerald-600"} flex items-center justify-center text-white`}>
                            <Bus className="w-4 h-4"/>
                        </div>
                        <span className="font-extrabold text-base tracking-tight text-slate-900 dark:text-white">
                            {L.BRAND_NAME}
                        </span>
                    </div>
                </div>

                <div
                    className="flex items-center gap-1.5 bg-slate-100 dark:bg-white/5 p-1 rounded-xl text-xs font-semibold">
                    {isTerms ? (
                        <>
                            <span
                                className="px-3 py-1 rounded-lg bg-white dark:bg-white/15 text-blue-600 dark:text-blue-400 shadow-xs">
                                {UI_TEXT.COMMON.TERMS_OF_SERVICE}
                            </span>
                            <Link href="/privacy" className={INACTIVE_TAB_CLASS}>
                                {UI_TEXT.COMMON.PRIVACY_POLICY}
                            </Link>
                        </>
                    ) : (
                        <>
                            <Link href="/terms" className={INACTIVE_TAB_CLASS}>
                                {UI_TEXT.COMMON.TERMS_OF_SERVICE}
                            </Link>
                            <span
                                className="px-3 py-1 rounded-lg bg-white dark:bg-white/15 text-emerald-600 dark:text-emerald-400 shadow-xs">
                                {UI_TEXT.COMMON.PRIVACY_POLICY}
                            </span>
                        </>
                    )}
                </div>
            </div>
        </header>
    );
}
