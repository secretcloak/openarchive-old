import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // In development the React app talks to the Express API through this proxy (same origin)
    proxy: {
      '/api': 'http://localhost:4000',
      '/healthz': 'http://localhost:4000',
    },
  },
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 300,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    css: false,
  },
});
