import path from "node:path";
import { defineConfig } from "vite";

const isolationHeaders = {
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Embedder-Policy": "require-corp",
};

export default defineConfig({
    base: "/n-body-sim/",
    resolve: {
        alias: {
            "elkjs/lib/elk.bundled.js": path.resolve(import.meta.dirname, "src/shims/elkjs.ts"),
        },
    },
    build: {
        target: "es2015",
        minify: "oxc",
        cssMinify: "lightningcss",
        chunkSizeWarningLimit: 1000,
        rollupOptions: {
            output: {
                manualChunks: (id) => {
                    if (
                        id.includes("node_modules/mermaid") ||
                        id.includes("node_modules/@mermaid-js") ||
                        id.includes("node_modules/dagre") ||
                        id.includes("node_modules/d3") ||
                        id.includes("node_modules/cytoscape") ||
                        id.includes("node_modules/chevrotain") ||
                        id.includes("node_modules/@upsetjs")
                    ) {
                        return undefined;
                    }
                    if (id.includes("node_modules/three")) return "three";
                    if (id.includes("node_modules/katex")) return "katex";
                    if (id.includes("node_modules/lil-gui")) return "lil-gui";
                    if (id.includes("node_modules/chroma-js")) return "chroma-js";
                },
                codeSplitting: true,
            },
            treeshake: {
                moduleSideEffects: (id) => {
                    if (id.includes("node_modules/katex")) return false;
                    if (id.includes("node_modules/lil-gui")) return false;
                    return true;
                },
            },
        },
    },
    css: {
        transformer: "lightningcss",
        lightningcss: {
            targets: {
                chrome: 80,
                firefox: 75,
                safari: 14,
                edge: 90,
            },
        },
    },
    worker: {
        format: "es",
        plugins: () => [],
    },
    server: {
        headers: isolationHeaders,
    },
    preview: {
        headers: isolationHeaders,
    },
});
