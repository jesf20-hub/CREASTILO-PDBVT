import { defineConfig, devices } from '@playwright/test';

/**
 * Config E2E — requiere backend Y frontend corriendo con datos sembrados
 * (usuario admin/Admin123! del seed principal, ver backend/prisma/seed.ts).
 *
 * Primera vez: npx playwright install (descarga los navegadores).
 * Correr: npx playwright test
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'html',
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  // Levanta el frontend automáticamente si no está corriendo (dev server con proxy a :3000).
  // El backend (:3000) debe estar corriendo aparte — no lo arrancamos aquí porque
  // necesita la base de datos ya sembrada primero.
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
