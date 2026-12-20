"use client";

import {useEffect} from "react";

export default function GlobalError({
                                        error,
                                        retry,
                                    }: {
    error: unknown;
    retry: () => void;
}) {
    useEffect(() => {
        console.error("[GlobalError]", error);
    }, [error]);

    return (
        <html lang="ko">
        <body
            style={{
                margin: 0,
                minHeight: "100vh",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "24px",
                backgroundColor: "#090d16",
                color: "#f8fafc",
                fontFamily: "-apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', sans-serif",
            }}
        >
        <div
            style={{
                maxWidth: "420px",
                width: "100%",
                padding: "32px 24px",
                borderRadius: "24px",
                border: "1px solid rgba(255,255,255,0.12)",
                backgroundColor: "rgba(15,23,42,0.92)",
                textAlign: "center",
            }}
        >
            <h1 style={{fontSize: "18px", fontWeight: 800, margin: "0 0 8px"}}>
                앱을 표시하는 중 문제가 발생했습니다
            </h1>
            <p style={{fontSize: "14px", color: "#94a3b8", margin: "0 0 20px", lineHeight: 1.5}}>
                잠시 후 다시 시도해 주세요.
            </p>
            <button
                type="button"
                onClick={() => retry()}
                style={{
                    padding: "10px 20px",
                    borderRadius: "12px",
                    border: "none",
                    backgroundColor: "#2563eb",
                    color: "#ffffff",
                    fontSize: "14px",
                    fontWeight: 700,
                    cursor: "pointer",
                }}
            >
                다시 시도
            </button>
        </div>
        </body>
        </html>
    );
}
