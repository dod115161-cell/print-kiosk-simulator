// Offline build: ONE html file that opens by double-click (file://).
// Everything (JS, CSS, worker) is inlined; no module scripts, no dynamic chunks.
import { defineConfig, mergeConfig } from 'vite';
import base from './vite.config.js';

function inlineAll() {
  return {
    name: 'inline-all',
    enforce: 'post',
    generateBundle(_, bundle) {
      const html = bundle['index.html'];
      let src = html.source;
      let js = '';
      for (const [name, chunk] of Object.entries(bundle)) {
        const file = name.split('/').pop();
        if (name.endsWith('.js')) {
          js += chunk.code.replace(/<\/script/gi, '<\\/script');
          src = src.replace(new RegExp(`<script[^>]*${file}[^>]*></script>`), '');
          delete bundle[name];
        } else if (name.endsWith('.css')) {
          src = src.replace(new RegExp(`<link[^>]*${file}[^>]*>`), () => `<style>${chunk.source}</style>`);
          delete bundle[name];
        }
      }
      // classic inline script at the end of body (DOM already exists)
      html.source = src.replace('</body>', () => `<script>${js}</script></body>`);
    },
  };
}

export default mergeConfig(base, defineConfig({
  plugins: [inlineAll()],
  build: {
    outDir: 'dist-offline',
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
    modulePreload: false,
    rolldownOptions: { output: { format: 'iife', inlineDynamicImports: true } },
  },
}));
