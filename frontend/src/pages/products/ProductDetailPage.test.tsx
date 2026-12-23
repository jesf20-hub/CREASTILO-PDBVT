import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { productsApi } from '@/services/api';
import ProductDetailPage from './ProductDetailPage';

vi.mock('@/services/api', () => ({ productsApi: { get: vi.fn() } }));
vi.mock('./PaqueteCard', () => ({ default: () => null }));
vi.mock('./ResurtidoCard', () => ({ default: ({ unidad }: { unidad?: string }) => <p>Tarjeta de Resurtido por {unidad}</p> }));
afterEach(cleanup);

const abrir = async (esCompuesto: boolean) => {
  vi.mocked(productsApi.get).mockResolvedValue({ data: { id: 5, descripcionCorta: 'Arroz', estatus: 'ACTIVO', esCompuesto, unidadMedida: { nombre: 'Pieza' } } } as any);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/products/5']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes><Route path="/products/:id" element={<ProductDetailPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByRole('heading', { name: 'Arroz' });
};

it('un producto lleva la tarjeta de Resurtido, con su unidad', async () => {
  await abrir(false);
  expect(screen.getByText('Tarjeta de Resurtido por Pieza')).toBeInTheDocument();
});

it('un paquete no la lleva: no tiene existencia propia', async () => {
  await abrir(true);
  expect(screen.queryByText(/Tarjeta de Resurtido/)).not.toBeInTheDocument();
});
