import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { PSE_SW_CACHED } from './src/utils/constants';

export default defineConfig({
  base: '/dashboard-iphone/',
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          recharts: ['recharts'],
        },
      },
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.png'],
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        // The holiday snow and its picture are kept with the rest of the app.
        // A browser remembers a failed import() for as long as the page lives and
        // never asks again (Chromium and WebKit, 23.12.2026), so an app opened in
        // a lift would stay without the snow until it was closed. About 105 kB,
        // once.
        globPatterns: ['**/*.{js,css,html}', '**/pocztowka-*.webp'],
        runtimeCaching: [
          {
            // Written by a scheduled job, not by the build, and json falls
            // outside the default precache patterns — so without this the card
            // simply vanishes offline. Network first keeps it current when there
            // is a connection, and readable when there is not.
            urlPattern: /\/summary\.json$/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'summary-cache',
              expiration: { maxEntries: 1, maxAgeSeconds: 24 * 60 * 60 },
              networkTimeoutSeconds: 5,
            },
          },
          {
            // Same reasoning as summary.json above, and a separate cache entry
            // for the same reason: two files written by the same generator, at
            // different times, must not evict each other out of a shared slot.
            urlPattern: /\/ceny\.json$/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'ceny-cache',
              expiration: { maxEntries: 1, maxAgeSeconds: 24 * 60 * 60 },
              networkTimeoutSeconds: 5,
            },
          },
          {
            // The third file from the same generator, in its own slot for the
            // same reason. Offline, the card still shows its last headlines —
            // with "nieaktualne" once they are old enough to need saying.
            urlPattern: /\/news\.json$/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'news-cache',
              expiration: { maxEntries: 1, maxAgeSeconds: 24 * 60 * 60 },
              networkTimeoutSeconds: 5,
            },
          },
          {
            // Everything from PSE except the forecast — see PSE_SW_CACHED.
            urlPattern: PSE_SW_CACHED,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'pse-api-cache',
              expiration: { maxEntries: 50, maxAgeSeconds: 3600 },
              networkTimeoutSeconds: 10,
            },
          },
        ],
      },
      manifest: {
        name: 'PSE Dashboard - Monitoring Rezerw Mocy',
        short_name: 'PSE Dashboard',
        description: 'Monitoring prognozowanych rezerw mocy w Krajowym Systemie Elektroenergetycznym',
        start_url: './',
        display: 'standalone',
        orientation: 'portrait-primary',
        background_color: '#0a84ff',
        theme_color: '#0a84ff',
        lang: 'pl',
        categories: ['utilities', 'productivity', 'business'],
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        // No `shortcuts`. Two used to sit here promising "Aktualne alerty" and
        // "Odśwież dane" through `./#alerts` and `./#refresh`, but nothing in
        // the app has ever read `location.hash` — both merely opened it as
        // usual. Safari does not render manifest shortcuts at all, so on the
        // phone this app is installed on they were invisible as well as inert.
        prefer_related_applications: false,
      },
    }),
  ],
});
