"use client";

import React, {Component, type ErrorInfo, type ReactNode} from "react";
import {AlertTriangle, RotateCcw} from "lucide-react";

interface MapErrorBoundaryProps {
    children: ReactNode;
}

interface MapErrorBoundaryState {
    hasError: boolean;
}

export class MapErrorBoundary extends Component<MapErrorBoundaryProps, MapErrorBoundaryState> {
    constructor(props: MapErrorBoundaryProps) {
        super(props);
        this.state = {hasError: false};
    }

    static getDerivedStateFromError(): MapErrorBoundaryState {
        return {hasError: true};
    }

    componentDidCatch(error: Error, info: ErrorInfo) {
        console.error("[MapErrorBoundary]", error, info);
    }

    render() {
        if (this.state.hasError) {
            return (
                <div className="absolute inset-0 flex items-center justify-center p-6 bg-slate-100 dark:bg-[#090d16]">
                    <div
                        className="max-w-sm w-full rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/90 p-6 text-center shadow-lg space-y-3">
                        <div
                            className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400">
                            <AlertTriangle className="h-5 w-5"/>
                        </div>
                        <h2 className="text-base font-black text-slate-900 dark:text-white">
                            지도를 표시할 수 없습니다
                        </h2>
                        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                            브라우저 WebGL 오류 또는 일시적인 네트워크 문제일 수 있습니다.
                        </p>
                        <button
                            type="button"
                            onClick={this.handleRetry}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors cursor-pointer"
                        >
                            <RotateCcw className="h-3.5 w-3.5"/>
                            <span>지도 다시 불러오기</span>
                        </button>
                    </div>
                </div>
            );
        }

        return this.props.children;
    }

    private handleRetry = () => {
        this.setState({hasError: false});
    };
}
