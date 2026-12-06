import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // relative paths so the build also works on GitHub Pages
  worker: { format: 'es' }, // our worker uses ES module imports
});
