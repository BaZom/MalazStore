import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'src/client',
  plugins: [react()],
  build: { outDir: '../../dist/client', emptyOutDir: true },
  server: {
    port: 5173,
    host: true, // reachable from phones on the same Wi-Fi (http://<mac-ip>:5173)
    proxy: { '/api/': 'http://localhost:3100' }, // trailing slash: '/api' alone would also catch the module /api.ts
  },
});
