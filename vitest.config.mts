import path from "path";
import {defineConfig} from "vitest/config";

export default defineConfig({
    test: {
        environment: "node",
    }, resolve: {
        alias: {
            "@": path.resolve(import.meta.dirname, "./src"),
            "@shared": path.resolve(import.meta.dirname, "./src/shared"),
            "@entities": path.resolve(import.meta.dirname, "./src/entities"),
            "@features": path.resolve(import.meta.dirname, "./src/features"),
            "@widgets": path.resolve(import.meta.dirname, "./src/widgets"),
            "@app": path.resolve(import.meta.dirname, "./src/app"),
            "server-only": path.resolve(import.meta.dirname, "./node_modules/server-only/empty.js"),
        },
    },
});
