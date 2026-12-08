import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { pdfAssets } from "./pdf-assets.config.ts";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    pdfAssets(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg", "robots.txt"],
      manifest: {
        name: "Rekaluna",
        short_name: "Rekaluna",
        description: "The everyday workspace for print professionals.",
        theme_color: "#4F46E5",
        background_color: "#F6F7F8",
        display: "standalone",
        start_url: "/",
        icons: [
          {
            src: "/icon-192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "/icon-512.png",
            sizes: "512x512",
            type: "image/png",
          },
          {
            src: "/icon-maskable.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,mjs,css,html,svg,png,woff2,ico}", "pdf-assets/**/*.{bcmap,pfb,ttf,otf,wasm,icc}"],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        // Keep the standalone donation page out of the SPA navigation fallback.
        navigateFallbackDenylist: [/^\/donate(?:\/.*)?$/],
      },
    }),
  ],
  server: {
    host: "0.0.0.0",
    port: 5173,
    allowedHosts: true,
  },
});
