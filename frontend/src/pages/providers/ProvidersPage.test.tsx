import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { providersApi } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import ProvidersPage from './ProvidersPage';

vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('@/services/api', () => ({ providersApi: { list: vi.fn(), create: vi.fn(), update: vi.fn(), importCsv: vi.fn() }, authApi: {} }));
vi.mock('@/components/ui/ExportButton', () => ({ default: () => null }));

const api = vi.mocked(providersApi);
const proveedor = {
  id: 7, codigo: 'PROV-7', rfc: 'ABC010101AB1', razonSocial: 'Abarrotes del Norte', nombreComercial: null,
  contactoNombre: 'Ana', contactoEmail: null, contactoTelefono: null, direccion: null, ciudad: null, estado: null,
  diasCredito: 30, limiteCredito: '5000', estatus: 'ACTIVO',
};

function abrir(...permisos: string[]) {
  useAuthStore.setState({ user: { id: 2, roles: [{ id: 3, nombre: 'X', permisos: permisos.map((nombre, i) => ({ id: i + 1, nombre })) }] } as any });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ProvidersPage /></QueryClientProvider>);
}
const campo = (nombre: string) => screen.getByLabelText(nombre) as HTMLInputElement;
const escribir = (nombre: string, value: string) => fireEvent.change(campo(nombre), { target: { value } });
const guardar = () => fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

beforeEach(() => {
  vi.resetAllMocks();
  api.list.mockResolvedValue({ data: { data: [proveedor] } } as any);
  api.create.mockResolvedValue({ data: { id: 8 } } as any);
  api.update.mockResolvedValue({ data: { id: 7 } } as any);
});
afterEach(cleanup);

// No había forma de dar de alta un proveedor desde la pantalla: sólo por CSV.
describe('Proveedores: alta', () => {
  it('da de alta con el RFC en mayúsculas y sin mandar campos vacíos', async () => {
    abrir('providers.read', 'providers.create');
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo proveedor' }));
    escribir('Código', 'PROV-8');
    escribir('RFC', ' xyz020202ab3 ');
    escribir('Razón social', 'Distribuidora Sur');
    escribir('Días de crédito', '15');
    guardar();
    await waitFor(() => expect(api.create).toHaveBeenCalled());
    expect(api.create.mock.calls[0][0]).toEqual({ codigo: 'PROV-8', rfc: 'XYZ020202AB3', razonSocial: 'Distribuidora Sur', diasCredito: 15, limiteCredito: 0 });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Proveedor dado de alta'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([
    ['RFC', 'ABC01', 'El RFC no es válido'],
    ['Razón social', '', 'Escribe la razón social'],
    ['Correo', 'ana@', 'El correo no es válido'],
  ])('con %s «%s» no guarda y dice por qué', async (nombre, valor, mensaje) => {
    abrir('providers.read', 'providers.create');
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo proveedor' }));
    escribir('Código', 'PROV-8');
    escribir('RFC', 'XYZ020202AB3');
    escribir('Razón social', 'Distribuidora Sur');
    escribir(nombre, valor);
    guardar();
    expect(screen.getByRole('alert')).toHaveTextContent(mensaje);
    expect(api.create).not.toHaveBeenCalled();
  });

  it('enseña el motivo del rechazo del servidor', async () => {
    api.create.mockRejectedValue({ response: { data: { message: 'El RFC ya está registrado' } } });
    abrir('providers.read', 'providers.create');
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo proveedor' }));
    escribir('Código', 'PROV-8');
    escribir('RFC', 'ABC010101AB1');
    escribir('Razón social', 'Distribuidora Sur');
    guardar();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('El RFC ya está registrado'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('sin providers.create no aparece el botón', async () => {
    abrir('providers.read');
    await screen.findByText('Abarrotes del Norte');
    expect(screen.queryByRole('button', { name: 'Nuevo proveedor' })).not.toBeInTheDocument();
  });
});

describe('Proveedores: edición', () => {
  it('edita sin tocar código ni RFC y manda sólo lo que acepta el servidor', async () => {
    abrir('providers.read', 'providers.update');
    fireEvent.click(await screen.findByRole('button', { name: 'Editar Abarrotes del Norte' }));
    expect(campo('Código')).toHaveAttribute('readonly');
    expect(campo('RFC')).toHaveAttribute('readonly');
    expect(campo('Contacto').value).toBe('Ana');
    escribir('Ciudad', 'Chihuahua');
    fireEvent.change(screen.getByLabelText('Estatus'), { target: { value: 'INACTIVO' } });
    guardar();
    await waitFor(() => expect(api.update).toHaveBeenCalled());
    expect(api.update.mock.calls[0]).toEqual([7, {
      razonSocial: 'Abarrotes del Norte', contactoNombre: 'Ana', ciudad: 'Chihuahua',
      diasCredito: 30, limiteCredito: 5000, estatus: 'INACTIVO',
    }]);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Proveedor guardado'));
  });

  it('sin providers.update no se puede editar', async () => {
    abrir('providers.read', 'providers.create');
    await screen.findByText('Abarrotes del Norte');
    expect(screen.queryByRole('button', { name: /^Editar/ })).not.toBeInTheDocument();
  });
});
