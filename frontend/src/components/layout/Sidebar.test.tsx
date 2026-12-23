import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import Sidebar from './Sidebar';

vi.mock('@/services/api', () => ({ authApi: {} }));

beforeEach(() => useAuthStore.setState({ user: { id: 1, roles: [{ nombre: 'ADMIN', nivel: 1 }] } as any }));
afterEach(cleanup);

it.each([
  ['/products', ['Catálogo']],
  ['/products/12', ['Catálogo']],
  ['/products/resurtido', ['Resurtido']],
  ['/products/prices', ['Precios Masivos']],
  ['/products/categories', ['Categorías']],
])('en %s el menú de Productos sólo marca %j', (ruta, marcados) => {
  render(<MemoryRouter initialEntries={[ruta]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Sidebar /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: /Comercialización e Inventarios/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Productos' }));
  expect(screen.getAllByRole('link').filter((a) => a.className.includes('bg-primary-600')).map((a) => a.textContent)).toEqual(marcados);
});
