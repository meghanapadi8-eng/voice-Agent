import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg", "audio-input-processor.js", "audio-output-processor.js"],
      manifest: {
        name: "Rythu Voice — రైతు వాయిస్",
        short_name: "Rythu Voice",
        description: "మీ పంట, మీ మాట. A voice-first assistant for farmers.",
        theme_color: "#f5f7f0",
        background_color: "#f5f7f0",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "/favicon.svg", sizes: "any", type: "image/svg+xml", purpose: "any maskable" },
        ],
      },
      workbox: {
        navigateFallback: "/index.html",
        globPatterns: ["**/*.{js,css,html,svg,woff2}"],
      },
    }),
  ],
  server: {
    proxy: {
      "/api": "http://localhost:3001",
      "/live": { target: "ws://localhost:3001", ws: true },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (/\/(react|react-dom|scheduler)\//.test(id)) return "react-vendor";
          if (/\/(recharts|d3-[^/]+)\//.test(id)) return "charts-vendor";
          if (/\/(framer-motion|motion-dom|motion-utils)\//.test(id)) return "motion-vendor";
          if (/\/(i18next|react-i18next)\//.test(id)) return "i18n-vendor";
          return undefined;
        },
      },
    },
  },
});
