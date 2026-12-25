/// <reference types="vite-plugin-pwa/vanillajs" />
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './styles/malaz.css';
import { App } from './App.tsx';
import { setUpdateReady } from './device.ts';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Block 04b: the service worker (built by vite-plugin-pwa; does nothing in `npm run dev`). A new version waits for
// "حدّث" in the app; the page never reloads by itself. It looks for a new version every hour.
let asked = false;
const updateSW = registerSW({
  onNeedRefresh: () =>
    setUpdateReady(() => {
      asked = true;
      void updateSW();
      window.setTimeout(() => window.location.reload(), 3000); // e.g. another tab already switched to it
    }),
  onNeedReload: () => {
    if (asked) window.location.reload();
  },
  onRegisteredSW: (_url, registration) => {
    if (registration) window.setInterval(() => void registration.update().catch(() => {}), 60 * 60 * 1000);
  },
});
