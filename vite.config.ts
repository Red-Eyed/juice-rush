import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: ['safari16.4', 'chrome110', 'firefox115'],
    chunkSizeWarningLimit: 1400,
    rolldownOptions: {
      input: {
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        update: fileURLToPath(new URL('./update.html', import.meta.url)),
      },
    },
  },
});
