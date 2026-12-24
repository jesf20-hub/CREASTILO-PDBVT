import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import Layout from './Layout';

vi.mock('@/services/api', () => ({ authApi: {} }));
vi.mock('./NotificationBell', () => ({ default: () => null }));
vi.mock('./BranchSwitcher', () => ({ default: () => null }));
vi.mock('@/components/ui/GlobalSearch', () => ({ default: () => null }));
vi.mock('@/components/ui/AiChatWidget', () => ({ default: () => null }));

afterEach(cleanup);

it('en el celular, el botón ☰ abre el menú y el contenido no deja margen para él', () => {
  useAuthStore.setState({ isAuthenticated: true, isLoading: false, loadProfile: vi.fn(), user: { id: 1, roles: [{ nombre: 'ADMIN', nivel: 1 }] } as any });
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Layout /></MemoryRouter>);
  const aside = screen.getByRole('navigation', { name: 'Menú principal' }).closest('aside')!;
  expect(aside.className).toContain('-translate-x-full');
  expect(screen.getByRole('main').className).toContain('md:ml-64');
  expect(screen.getByRole('main').className).not.toMatch(/(^|\s)ml-64/);
  fireEvent.click(screen.getByRole('button', { name: 'Abrir menú' }));
  expect(aside.className).not.toContain('-translate-x-full');
});
