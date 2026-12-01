import { defineConfig } from 'vite';

export default defineConfig({
  // Относительные пути: игра работает и в превью, и на GitHub Pages в подпапке.
  base: './',
  server: {
    host: '0.0.0.0',
    port: 8000,
    strictPort: true,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 8000,
    strictPort: true,
    allowedHosts: true,
  },
  build: {
    chunkSizeWarningLimit: 1500,
  },
});
