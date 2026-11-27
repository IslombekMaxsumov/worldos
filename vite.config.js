import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // relative paths: the build can be hosted from any folder
  build: { chunkSizeWarningLimit: 2500 },
});
