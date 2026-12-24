import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import Inicio from './Inicio';

vi.mock('@/services/api', () => ({ authApi: {} }));
vi.mock('./DashboardPage', () => ({ default: () => <p>Tablero</p> }));

function Donde() {
  return <p>Estoy en {useLocation().pathname}</p>;
}

const conPermisos = (...permisos: string[]) =>
  ({ id: 2, roles: [{ id: 3, nombre: 'X', permisos: permisos.map((nombre, i) => ({ id: i + 1, nombre })) }] }) as any;

function abrir(user: any) {
  useAuthStore.setState({ user });
  render(
    <MemoryRouter initialEntries={['/']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/" element={<Inicio />} />
        <Route path="*" element={<Donde />} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(cleanup);

// Un rol sin dashboard.read entraba a un tablero en ceros (las consultas daban 403).
describe('Inicio: cada quien entra a su pantalla', () => {
  it('con dashboard.read ve el tablero', () => {
    abrir(conPermisos('dashboard.read', 'sales.create'));
    expect(screen.getByText('Tablero')).toBeInTheDocument();
  });

  it('ADMIN ve el tablero', () => {
    abrir({ id: 1, roles: [{ nombre: 'ADMIN', nivel: 1 }] });
    expect(screen.getByText('Tablero')).toBeInTheDocument();
  });

  it.each([
    ['el vendedor', ['sales.create', 'sales.read', 'inventory.read'], '/sales'],
    ['el almacenista', ['inventory.read', 'purchases.read', 'purchases.receive'], '/inventory'],
    ['quien sólo ve compras', ['purchases.read'], '/purchases/orders'],
    ['quien sólo ve contabilidad', ['contable.read'], '/contable/polizas'],
    ['quien sólo ve rutas', ['rutas.read'], '/reparto'],
    ['quien no tiene ninguna pantalla', ['rutas.deliver'], '/profile'],
  ])('%s va a su pantalla', (_, permisos, ruta) => {
    abrir(conPermisos(...permisos));
    expect(screen.getByText(`Estoy en ${ruta}`)).toBeInTheDocument();
    expect(screen.queryByText('Tablero')).not.toBeInTheDocument();
  });

  it('mientras no llegan los permisos (justo después del login) espera, no manda a ningún lado', () => {
    abrir({ id: 2, roles: [{ id: 3, nombre: 'VENDEDOR', nivel: 10 }] });
    expect(screen.queryByText(/Estoy en/)).not.toBeInTheDocument();
    expect(screen.queryByText('Tablero')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toBeInTheDocument();
  });
});
