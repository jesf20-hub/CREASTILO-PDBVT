// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AxiosError } from 'axios';
import { api, authApi } from './api';

/** Simula un servidor que responde 401 a todo. */
const responder401 = (message: string) =>
  vi.fn(async (config: any) => {
    const response = { status: 401, statusText: 'Unauthorized', data: { message }, headers: {}, config };
    throw new AxiosError('401', 'ERR_BAD_REQUEST', config, null, response as any);
  });

describe('respuesta 401', () => {
  const adaptador = api.defaults.adapter;
  let ubicacion: { href: string };

  beforeEach(() => {
    ubicacion = { href: '/actual' };
    vi.stubGlobal('location', ubicacion);
    localStorage.clear();
  });

  afterEach(() => {
    api.defaults.adapter = adaptador;
    vi.unstubAllGlobals();
  });

  it.each(['Credenciales inválidas', '2FA_REQUIRED'])(
    'en el login entrega el error (%s) sin recargar la página',
    async (mensaje) => {
      api.defaults.adapter = responder401(mensaje);
      localStorage.setItem('rememberedUser', 'admin');

      await expect(authApi.login({ username: 'admin', password: 'x' })).rejects.toMatchObject({
        response: { data: { message: mensaje } },
      });

      expect(ubicacion.href).toBe('/actual');
      expect(localStorage.getItem('rememberedUser')).toBe('admin');
    },
  );

  it('en cualquier otra ruta sin sesión manda al login', async () => {
    api.defaults.adapter = responder401('Unauthorized');

    await expect(api.get('/products')).rejects.toBeTruthy();

    expect(ubicacion.href).toBe('/login');
  });
});
