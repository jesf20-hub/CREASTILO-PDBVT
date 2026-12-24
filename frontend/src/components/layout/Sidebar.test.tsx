import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

// El menú pedía permisos que no existen (inventory.movements, accounts-receivable.read…):
// un rol que no fuera ADMIN no veía esas pantallas aunque tuviera el permiso del servidor.
it.each([
  ['ALMACENISTA', ['inventory.read', 'purchases.read', 'purchases.receive'], 'Comercialización e Inventarios', 'Inventarios', ['Movimientos', 'Lotes/Caducidades']],
  ['ALMACENISTA', ['inventory.read', 'purchases.read', 'purchases.receive'], 'Administración', 'Compras', ['Órdenes', 'Recepciones', 'Solicitudes']],
  ['CONTADOR', ['accounts_receivable.read', 'sales.read'], 'Ventas', 'CxC', ['Cuentas', 'Antigüedad']],
])('%s con %j ve %s → %s: %j', (rol, permisos, seccion, grupo, pantallas) => {
  // Misma forma que /auth/profile: cada rol con sus permisos, sin nivel.
  useAuthStore.setState({ user: { id: 2, roles: [{ id: 3, nombre: rol, permisos: permisos.map((nombre, i) => ({ id: i + 1, nombre })) }] } as any });
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Sidebar /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: new RegExp(seccion) }));
  fireEvent.click(screen.getByRole('button', { name: grupo }));
  for (const p of pantallas) expect(screen.getByRole('link', { name: p })).toBeInTheDocument();
});

// En el celular el menú ocupaba 256 px fijos y tapaba la pantalla: ahora se esconde y se abre con ☰.
describe('menú en el celular', () => {
  const menu = () => screen.getByRole('navigation', { name: 'Menú principal' }).closest('aside')!;
  const abrirEn = (abierto: boolean, onCerrar = vi.fn(), ruta = '/') => {
    render(
      <MemoryRouter initialEntries={[ruta]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Sidebar abierto={abierto} onCerrar={onCerrar} />
      </MemoryRouter>,
    );
    return onCerrar;
  };

  it('cerrado, se esconde a la izquierda en pantallas chicas y se ve siempre desde md', () => {
    abrirEn(false);
    expect(menu().className).toContain('-translate-x-full');
    expect(menu().className).toContain('md:translate-x-0');
    expect(screen.queryByTestId('fondo-menu')).not.toBeInTheDocument();
  });

  it('abierto, se ve con un fondo que lo cierra al tocarlo', () => {
    const onCerrar = abrirEn(true);
    expect(menu().className).not.toContain('-translate-x-full');
    fireEvent.click(screen.getByTestId('fondo-menu'));
    expect(onCerrar).toHaveBeenCalled();
  });

  it('se cierra con el botón ✕ y con Esc', () => {
    const onCerrar = abrirEn(true);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar menú' }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCerrar).toHaveBeenCalledTimes(2);
  });

  it('al elegir una pantalla, se cierra', () => {
    const onCerrar = abrirEn(true);
    fireEvent.click(screen.getByRole('button', { name: /Comercialización e Inventarios/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Productos' }));
    fireEvent.click(screen.getByRole('link', { name: 'Catálogo' }));
    expect(onCerrar).toHaveBeenCalled();
  });
});
