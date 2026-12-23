import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

// `npm run dev:phone` runs Vite with --mode phone: same dev server over HTTPS with a self-signed
// certificate (made on first run, kept in node_modules/.vite), because phone browsers only open the
// camera on https. `npm run dev` stays plain http.
export default defineConfig(({ mode }) => ({
  root: 'src/client',
  plugins: [react(), mode === 'phone' && basicSsl()],
  build: { outDir: '../../dist/client', emptyOutDir: true },
  server: {
    port: 5173,
    host: true, // reachable from phones on the same Wi-Fi (http://<mac-ip>:5173)
    proxy: { '/api/': 'http://localhost:3100' }, // trailing slash: '/api' alone would also catch the module /api.ts
  },
}));
