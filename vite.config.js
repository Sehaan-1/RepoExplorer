import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import svgr from "vite-plugin-svgr";
import { copyFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

// Let GitHub Pages serve React Router deep links through the app shell.
function spaDeepLinkFallback() {
  let outDir;

  return {
    name: "spa-deep-link-fallback",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const indexHtml = resolve(outDir, "index.html");
      if (existsSync(indexHtml)) {
        copyFileSync(indexHtml, resolve(outDir, "404.html"));
      }
    },
  };
}

const rawBase = process.env.VITE_BASE_PATH || "/";
const base = rawBase.endsWith("/") ? rawBase : `${rawBase}/`;

export default defineConfig(() => ({
  plugins: [react(), tailwindcss(), svgr(), spaDeepLinkFallback()],
  base,
  server: {
    // Bind all interfaces and accept tunneled/preview hostnames in dev.
    host: true,
    allowedHosts: true,
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: "./src/test/setup.js",
    exclude: ["node_modules/**", "e2e/**"],
  },
}));
