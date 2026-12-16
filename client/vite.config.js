import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Proxy : le navigateur ne parle qu'à Vite, qui relaye /api vers Express.
// (Aucun appel localhost côté navigateur — compatible aperçu distant.)
export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: true,
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${process.env.PORT || 3001}`,
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: true,
  },
});
