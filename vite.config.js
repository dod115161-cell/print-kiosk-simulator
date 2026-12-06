import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // relative paths so the build also works on GitHub Pages
  worker: { format: 'iife' }, // classic worker: runs from a blob URL, also offline
  // Three.js alone is ~560 kB minified; it is loaded lazily (only for Mode A/B),
  // so the landing page stays small. Raise the warning limit accordingly.
  build: { chunkSizeWarningLimit: 650 },
});
