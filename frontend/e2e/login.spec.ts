import { test, expect } from '@playwright/test';

/**
 * E2E de login — requiere backend en :3000 con la base de datos sembrada
 * (npx prisma db seed) para que exista admin/Admin123!.
 */

test.describe('Login', () => {
  test('login exitoso con credenciales válidas redirige al dashboard', async ({ page }) => {
    await page.goto('/login');

    await expect(page.getByRole('heading', { name: 'ERP Abarrotes' })).toBeVisible();

    await page.locator('input[type="text"]').first().fill('admin');
    await page.locator('input[type="password"]').fill('Admin123!');
    await page.getByRole('button', { name: 'Iniciar Sesion' }).click();

    // Tras login exitoso, App.tsx navega a "/" (Dashboard)
    await expect(page).toHaveURL('http://localhost:5173/');
    await expect(page.getByText('Bienvenido')).toBeVisible();
  });

  test('login con credenciales inválidas muestra error y no navega', async ({ page }) => {
    await page.goto('/login');

    await page.locator('input[type="text"]').first().fill('admin');
    await page.locator('input[type="password"]').fill('password-incorrecta');
    await page.getByRole('button', { name: 'Iniciar Sesion' }).click();

    await expect(page.getByText(/Credenciales inválidas|Error al iniciar sesion/i)).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('form vacío no envía la petición (validación de cliente)', async ({ page }) => {
    await page.goto('/login');

    await page.getByRole('button', { name: 'Iniciar Sesion' }).click();

    await expect(page.getByText('Ingrese usuario y contraseña')).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('ruta protegida sin sesión redirige a /login', async ({ page }) => {
    await page.goto('/products');
    await expect(page).toHaveURL(/\/login$/);
  });
});
