import type {NextConfig} from "next";
import packageJson from "./package.json";

const CSP_REPORT_ONLY = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://tiles.openfreemap.org https://va.vercel-scripts.com",
    "font-src 'self' data: https://tiles.openfreemap.org",
    "connect-src 'self' https://tiles.openfreemap.org https://router.project-osrm.org https://vitals.vercel-insights.com https://va.vercel-scripts.com",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
].join("; ");

const SECURITY_HEADERS = [
    {key: "X-Content-Type-Options", value: "nosniff"},
    {key: "X-Frame-Options", value: "SAMEORIGIN"},
    {key: "Referrer-Policy", value: "strict-origin-when-cross-origin"},
    {key: "Permissions-Policy", value: "camera=(), microphone=(), payment=(), geolocation=(self)"},
    {key: "Content-Security-Policy-Report-Only", value: CSP_REPORT_ONLY},
];

const nextConfig: NextConfig = {
    reactStrictMode: true,
    env: {
        NEXT_PUBLIC_APP_VERSION: packageJson.version,
    },
    async headers() {
        return [
            {
                source: "/(.*)",
                headers: SECURITY_HEADERS,
            },
            {
                source: "/schedule.json",
                headers: [
                    {
                        key: "Cache-Control",
                        value: "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
                    },
                ],
            },
            {
                source: "/:all((?!schedule\\.json$).*(?:json|geojson))",
                headers: [
                    {
                        key: "Cache-Control",
                        value: "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000",
                    },
                ],
            },
        ];
    },
    async redirects() {
        return [
            {source: "/live", destination: "/", permanent: true},
            {source: "/map", destination: "/", permanent: true},
            {source: "/square", destination: "/", permanent: false},
            {source: "/chat", destination: "/", permanent: false},
        ];
    },
};

export default nextConfig;
