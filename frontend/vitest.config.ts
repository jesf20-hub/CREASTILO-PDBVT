import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: './src/setupTests.ts',
    globals: true,
    // e2e/ usa @playwright/test, no vitest — excluirlo para que no se mezclen los runners.
    // release/ es el output de electron-builder (incluye una copia de backend/node_modules
    // con sus propios tests, ej. bcrypt) — sin excluirlo, Vitest los recoge por error.
    exclude: ['node_modules', 'e2e/**', 'dist', 'release/**'],
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
});
