"use client";

import {useEffect} from "react";
import Link from "next/link";
import {AlertTriangle, Home, RotateCcw} from "lucide-react";

export default function AppError({
                                     error,
                                     retry,
                                 }: {
    error: unknown;
    retry: () => void;
}) {
    useEffect(() => {
        console.error("[AppError]", error);
    }, [error]);

    const digest =
        error && typeof error === "object" && "digest" in error && typeof error.digest === "string"
            ? error.digest
            : null;

    return (
        <main
            className="min-h-dvh w-full flex items-center justify-center p-6 bg-slate-50 dark:bg-[#090d16] text-slate-900 dark:text-slate-100">
            <div
                className="max-w-md w-full rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/80 p-6 sm:p-8 shadow-xl text-center space-y-4">
                <div
                    className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400">
                    <AlertTriangle className="h-6 w-6"/>
                </div>
                <div className="space-y-1.5">
                    <h1 className="text-lg font-black tracking-tight">화면을 불러오지 못했습니다</h1>
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                        일시적인 오류가 발생했습니다. 다시 시도하거나 첫 화면으로 이동해 주세요.
                    </p>
                    {digest && (
                        <p className="text-[11px] font-mono text-slate-400 dark:text-slate-500 pt-1">
                            오류 코드: {digest}
                        </p>
                    )}
                </div>
                <div className="flex items-center justify-center gap-2.5 pt-2">
                    <button
                        type="button"
                        onClick={() => retry()}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold transition-colors cursor-pointer"
                    >
                        <RotateCcw className="h-4 w-4"/>
                        <span>다시 시도</span>
                    </button>
                    <Link
                        href="/"
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-800 dark:text-slate-100 text-sm font-bold transition-colors"
                    >
                        <Home className="h-4 w-4"/>
                        <span>홈으로</span>
                    </Link>
                </div>
            </div>
        </main>
    );
}
