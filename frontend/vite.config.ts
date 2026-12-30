import { fileURLToPath, URL } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import type { UserConfig } from "vitest/config";

import { EMBLEM_PATH, EMBLEM_VIEWBOX } from "./src/components/eagle/emblem-path";

/** Draws the emblem inside the loading screen of index.html, so it is there before any other file. */
const { width: W, height: H } = EMBLEM_VIEWBOX;
const splashEmblem = {
  name: "splash-emblem",
  transformIndexHtml: (html: string) =>
    html.replace(
      "<!--emblem-->",
      `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><defs><linearGradient id="splash-gold" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="#F3E3B3"/><stop offset="0.5" stop-color="#C9AE73"/><stop offset="1" stop-color="#8A6A2B"/></linearGradient><clipPath id="splash-level"><rect class="level" width="${W}" height="${H + 40}"/></clipPath><path id="splash-eagle" fill-rule="evenodd" d="${EMBLEM_PATH}"/></defs><use href="#splash-eagle" fill="rgba(217,191,133,0.14)" stroke="rgba(217,191,133,0.5)" stroke-width="8"/><g class="gold" clip-path="url(#splash-level)"><use href="#splash-eagle" fill="url(#splash-gold)"/></g></svg>`,
    ),
};

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const config: UserConfig = {
    plugins: [
      react(),
      splashEmblem,
      // Installable web app (PWA). The service worker precaches the app shell only: the built
      // JS/CSS/HTML, fonts and icons. Nothing from /api is ever stored, so account data (requests,
      // documents, notifications) never stays on the phone; offline the shell opens and shows the
      // "no connection" screen. Registered only in production builds.
      VitePWA({
        // The Android app ships its pages itself: no service worker there.
        disable: mode === "android",
        registerType: "autoUpdate",
        injectRegister: "script-defer",
        includeAssets: ["logo.svg", "icons/apple-touch-icon.png"],
        manifest: {
          id: "/citizen",
          name: "مركز خدمات المواطنين",
          short_name: "مركز الخدمات",
          description: "قدّم طلباتك وتابعها، وادفع الرسوم، واستلم الإشعارات من مركز خدمات المواطنين.",
          lang: "ar",
          dir: "rtl",
          start_url: "/citizen",
          scope: "/",
          display: "standalone",
          orientation: "portrait",
          theme_color: "#0D2620",
          background_color: "#061712",
          categories: ["government", "utilities"],
          icons: [
            { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
            { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
            { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
            { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          ],
          shortcuts: [
            {
              name: "طلباتي",
              url: "/citizen/requests",
              icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
            },
            {
              name: "تتبّع طلب",
              url: "/citizen/track",
              icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
            },
          ],
        },
        workbox: {
          globPatterns: ["**/*.{js,css,html,svg,png,woff2,webmanifest}"],
          // Large decorative pictures are not part of the shell: they are cached on first view below.
          globIgnores: ["hdri/**", "governorates/**", "stamps/**", "landing/**", "**/*-vietnamese-*"],
          // The landing page's 3D chunk is larger than Workbox's 2 MiB default.
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          navigateFallback: "/index.html",
          // Server routes must never be answered with the app shell. (/admin/… is the SPA's admin
          // workspace on this origin; Django's own admin is served by the backend's origin.)
          navigateFallbackDenylist: [/^\/api\//, /^\/media\//, /^\/static\//],
          cleanupOutdatedCaches: true,
          runtimeCaching: [
            {
              // Public decorative pictures (governorate shapes, stamps, landing art, 3D lighting).
              urlPattern: ({ url, sameOrigin }) =>
                sameOrigin && /^\/(hdri|governorates|stamps|landing)\//.test(url.pathname),
              handler: "CacheFirst",
              options: {
                cacheName: "csc-public-art",
                expiration: { maxEntries: 120, maxAgeSeconds: 30 * 24 * 60 * 60 },
              },
            },
          ],
        },
      }),
    ],
    resolve: {
      alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    },
    server: {
      // 5173 is the origin the backend trusts (CORS_ALLOWED_ORIGINS / CSRF_TRUSTED_ORIGINS).
      port: 5173,
      strictPort: true,
      // Same-origin requests in development: the session and csrftoken cookies stay first-party.
      // 127.0.0.1, not localhost: Node resolves localhost to ::1, where runserver does not listen.
      proxy: {
        "/api": { target: env.VITE_API_PROXY_TARGET || "http://127.0.0.1:8000", changeOrigin: true },
      },
    },
    // `npm run preview`: the production build with its service worker. The proxy keeps the Host
    // header (changeOrigin: false), so Django sees a same-origin request and the CSRF check passes
    // from any address the phone uses (localhost through `adb reverse`, or the PC's LAN address).
    preview: {
      port: 4173,
      proxy: {
        "/api": { target: env.VITE_API_PROXY_TARGET || "http://127.0.0.1:8000", changeOrigin: false },
      },
    },
    build: {
      rollupOptions: {
        output: {
          // Libraries change less often than the app: separate chunks stay cached between releases.
          manualChunks: {
            react: ["react", "react-dom", "react-router-dom"],
            mui: ["@mui/material", "@emotion/react", "@emotion/styled", "@emotion/cache"],
            data: ["axios", "@tanstack/react-query", "zustand", "i18next", "react-i18next"],
            // Loaded only by the landing hero scene.
            three: ["three", "@react-three/fiber"],
          },
        },
      },
    },
    test: {
      globals: true,
      environment: "jsdom",
      setupFiles: ["./src/test/setup.ts"],
      css: false,
      env: { VITE_USE_MOCKS: "false", VITE_API_BASE_URL: "/api/v1" },
    },
  };
  return config;
});
