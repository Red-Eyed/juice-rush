import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: { target: ['safari16.4', 'chrome110', 'firefox115'], chunkSizeWarningLimit: 1400 },
});
