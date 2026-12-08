"use client";

import React, {useEffect, useRef, useState} from "react";

export interface MarqueeTextProps {
    text: string;
    className?: string;
    containerClassName?: string;
    durationSeconds?: number;
    fadeEdges?: boolean;
    marqueeGapClassName?: string;
}

/**
 * A text component that continuously and smoothly scrolls (marquee) horizontally
 * only when the content overflows its container. If it fits, it remains static.
 */
export const MarqueeText: React.FC<MarqueeTextProps> = ({
                                                            text,
                                                            className = "",
                                                            containerClassName = "",
                                                            durationSeconds = 14,
                                                            fadeEdges = true,
                                                            marqueeGapClassName = "pr-8",
                                                        }) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const measureRef = useRef<HTMLSpanElement>(null);
    const [isOverflowing, setIsOverflowing] = useState(false);

    useEffect(() => {
        const container = containerRef.current;
        const measure = measureRef.current;
        if (!container || !measure) return;

        const checkOverflow = () => {
            // Require at least 8px overflow to prevent subpixel jitter loops
            const diff = measure.scrollWidth - container.clientWidth;
            setIsOverflowing(diff > 8);
        };

        checkOverflow();

        if (typeof ResizeObserver !== "undefined") {
            const observer = new ResizeObserver(checkOverflow);
            observer.observe(container);
            return () => observer.disconnect();
        }
    }, [text]);

    return (
        <div
            ref={containerRef}
            className={`relative w-full min-w-0 overflow-hidden ${
                isOverflowing && fadeEdges
                    ? "[mask-image:linear-gradient(to_right,transparent,black_8px,black_calc(100%-8px),transparent)] [-webkit-mask-image:linear-gradient(to_right,transparent,black_8px,black_calc(100%-8px),transparent)]"
                    : ""
            } ${containerClassName}`}
        >
            {/* Keep measurement out of layout so overflow detection cannot resize the parent. */}
            <span
                ref={measureRef}
                className={`pointer-events-none absolute left-0 top-0 -z-50 whitespace-nowrap opacity-0 ${className}`}
                aria-hidden="true"
            >
                {text}
            </span>

            {/* Static fallback in standard document flow establishes exact container bounds */}
            <span
                className={`inline-block max-w-full whitespace-nowrap truncate ${className} ${
                    isOverflowing ? "invisible pointer-events-none" : ""
                }`}
            >
                {text}
            </span>

            {/* Seamless marquee track when overflowing (absolute to prevent layout oscillation) */}
            {isOverflowing && (
                <div
                    className="absolute inset-y-0 left-0 flex items-center whitespace-nowrap will-change-transform hover:[animation-play-state:paused]"
                    style={{
                        animation: `marquee ${durationSeconds}s linear infinite`,
                    }}
                >
                    <span className={`${marqueeGapClassName} shrink-0 ${className}`}>
                        {text}
                    </span>
                    <span className={`${marqueeGapClassName} shrink-0 ${className}`} aria-hidden="true">
                        {text}
                    </span>
                </div>
            )}
        </div>
    );
};
