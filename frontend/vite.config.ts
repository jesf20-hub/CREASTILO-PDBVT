import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  base: '/',
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        // ERP_API_URL permite usar otro puerto si el 3000 está ocupado por otro proyecto.
        target: process.env.ERP_API_URL || 'http://localhost:3000',
        changeOrigin: true,
      },
      // Avisos en tiempo real (socket.io): pasan por el mismo servidor que la página.
      '/socket.io': {
        target: process.env.ERP_API_URL || 'http://localhost:3000',
        changeOrigin: true,
        ws: true,
      },
    },
  },
});
