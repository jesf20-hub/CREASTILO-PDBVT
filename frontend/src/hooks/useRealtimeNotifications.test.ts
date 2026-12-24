import { afterEach, describe, expect, it, vi } from 'vitest';

const io = vi.fn(() => ({ connected: false, on: vi.fn(), off: vi.fn() }));
vi.mock('socket.io-client', () => ({ io }));

afterEach(() => {
  delete (window as any).electronAPI;
  vi.resetModules();
  io.mockClear();
});

// Los avisos conectaban a http://localhost:3000 fijo: en otra computadora de la red,
// "localhost" es esa misma computadora y nunca llegaban.
describe('avisos en tiempo real: a qué servidor se conectan', () => {
  it('en el navegador, al mismo servidor que sirvió la página', async () => {
    const { connectSocket } = await import('./useRealtimeNotifications');
    connectSocket('tok');
    expect(io).toHaveBeenCalledWith('/notifications', expect.objectContaining({ auth: { token: 'tok' } }));
  });

  it('en la app de escritorio, al servidor local como el resto de la API', async () => {
    (window as any).electronAPI = {};
    const { connectSocket } = await import('./useRealtimeNotifications');
    connectSocket('tok');
    expect(io).toHaveBeenCalledWith('http://localhost:3000/notifications', expect.anything());
  });
});
