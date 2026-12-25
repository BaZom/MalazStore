import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { VitePWA } from 'vite-plugin-pwa';

// `npm run dev:phone` runs Vite with --mode phone: same dev server over HTTPS with a self-signed
// certificate (made on first run, kept in node_modules/.vite), because phone browsers only open the
// camera on https. `npm run dev` stays plain http.
// API_PORT: where /api/ goes in dev and `vite preview` (default 3100), e.g. a throwaway API for a live check.
const api = `http://localhost:${process.env.API_PORT ?? 3100}`;

export default defineConfig(({ mode }) => ({
  root: 'src/client',
  plugins: [
    react(),
    mode === 'phone' && basicSsl(),
    // Block 04b: a service worker keeps the app's own files (pages, code, fonts, the scanner's wasm, icons) so
    // the app opens without the net. It never touches /api: sales, stock and the device copy go through
    // src/client/sync.ts. An update waits for "حدّث" (registerType 'prompt'); main.tsx registers it.
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['apple-touch-icon.png'],
      manifest: {
        name: 'ملاذ ستور',
        short_name: 'ملاذ',
        lang: 'ar',
        dir: 'rtl',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: '#C8431F', // --tomato in src/client/styles/malaz.css
        background_color: '#FFF6F0', // --peach
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,wasm,woff2,png,svg}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024, // the scanner's wasm is about 1 MB
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: { outDir: '../../dist/client', emptyOutDir: true },
  server: {
    port: 5173,
    host: true, // reachable from phones on the same Wi-Fi (http://<mac-ip>:5173)
    proxy: { '/api/': api }, // trailing slash: '/api' alone would also catch the module /api.ts
  },
  preview: { proxy: { '/api/': api } },
}));
