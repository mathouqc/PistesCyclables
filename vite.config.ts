import { defineConfig } from 'vite';

export default defineConfig({
  // Relative paths: the build can be deployed to any subfolder (e.g. GitHub Pages).
  base: './',
  // MapLibre's worker is loaded as a module worker.
  worker: { format: 'es' },
  build: {
    // MapLibre alone is ~1 MB minified.
    chunkSizeWarningLimit: 1500,
  },
});
