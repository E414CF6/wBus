import type {NextConfig} from "next";
import packageJson from "./package.json";

const nextConfig: NextConfig = {
    reactStrictMode: true,
    env: {
        NEXT_PUBLIC_APP_VERSION: packageJson.version,
    },
    async headers() {
        return [{
            source: "/:all*(json|geojson)", headers: [{
                key: "Cache-Control", value: "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000",
            },],
        },];
    }, async redirects() {
        return [{
            source: "/live", destination: "/", permanent: true,
        }, {
            source: "/map", destination: "/", permanent: true,
        }, {
            source: "/square", destination: "/", permanent: false,
        }, {
            source: "/chat", destination: "/", permanent: false,
        },];
    },
};

export default nextConfig;
