"use client";

import {useEffect} from "react";

interface UseGlobalShortcutsOptions {
    enabled?: boolean;
    onOpenRoutePicker: () => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    if (target.isContentEditable) return true;
    const tagName = target.tagName;
    return tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT";
}

/**
 * Registers global keyboard shortcuts for the wBus app shell.
 * - Cmd/Ctrl+K or `/`: open RouteSelectModal (ignored when typing in inputs).
 */
export function useGlobalShortcuts({
                                       enabled = true,
                                       onOpenRoutePicker,
                                   }: UseGlobalShortcutsOptions): void {
    useEffect(() => {
        if (!enabled) return;

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.defaultPrevented || e.isComposing) return;
            if (isEditableTarget(e.target)) return;

            const isCmdK = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k";
            const isSlash = !e.metaKey && !e.ctrlKey && !e.altKey && e.key === "/";

            if (isCmdK || isSlash) {
                e.preventDefault();
                onOpenRoutePicker();
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [enabled, onOpenRoutePicker]);
}
