import { defineConfig } from 'vite'

// Static build with relative paths: OpenGame serves the folder as-is, index.html at its root.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'js',
    chunkSizeWarningLimit: 1200,
  },
  server: { host: true },
})
