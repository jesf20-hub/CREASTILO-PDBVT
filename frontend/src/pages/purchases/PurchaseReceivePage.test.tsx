import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { purchasesApi } from '@/services/api';
import PurchaseReceivePage from './PurchaseReceivePage';

vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('@/services/api', () => ({
  purchasesApi: { orders: vi.fn(), getOrder: vi.fn(), receive: vi.fn() }, warehousesApi: {}, resurtidoApi: {},
}));

const api = vi.mocked(purchasesApi);
const renglonDe = (productoId: number, descripcionCorta: string, costoUnitario: string) =>
  ({ productoId, producto: { descripcionCorta }, cantidadOrdenada: '10', cantidadRecibida: '0', costoUnitario });

const abrir = async (...detalles: unknown[]) => {
  api.getOrder.mockResolvedValue({ data: { id: 4, detalles } } as any);
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><PurchaseReceivePage /></QueryClientProvider>);
  await screen.findByRole('option', { name: /OC-4/ });
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '4' } });
  const cargar = await screen.findByRole('button', { name: 'Cargar productos pendientes' });
  await waitFor(() => { fireEvent.click(cargar); expect(screen.getByRole('table')).toBeInTheDocument(); });
};
const costo = (de: string) => screen.getByRole('textbox', { name: `Costo sin IVA de ${de}` }) as HTMLInputElement;
const escribir = (de: string, value: string) => fireEvent.change(costo(de), { target: { value } });
const registrar = () => fireEvent.click(screen.getByRole('button', { name: 'Registrar Recepción' }));
const costosEnviados = () => (api.receive.mock.calls[0][0] as any).items.map((i: any) => i.costoUnitario);

beforeEach(() => {
  vi.resetAllMocks();
  api.orders.mockResolvedValue({ data: { data: [{ id: 4, folio: 'OC-4', proveedor: { razonSocial: 'La Central' }, total: '135' }] } } as any);
  api.receive.mockResolvedValue({ data: {} } as any);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('Recepción: el costo que se guarda está a la vista', () => {
  it('empieza con el de la orden y dice para qué sirve', async () => {
    await abrir(renglonDe(1, 'Arroz', '13.5000'));
    expect(screen.getByRole('columnheader', { name: /Costo sin IVA/ })).toBeInTheDocument();
    expect(costo('Arroz').value).toBe('13.5');
    expect(screen.getByText(/Este costo quedará guardado para el proveedor/)).toBeInTheDocument();
    expect(screen.queryByText(/En la orden/)).not.toBeInTheDocument();
    registrar();
    await waitFor(() => expect(api.receive).toHaveBeenCalled());
    expect(costosEnviados()).toEqual([13.5]);
  });

  it('manda el escrito y señala que cambió respecto a la orden', async () => {
    await abrir(renglonDe(1, 'Arroz', '13.5'), renglonDe(2, 'Frijol', '20'));
    escribir('Arroz', '14.25');
    expect(within(costo('Arroz').closest('td')!).getByText('En la orden: $13.50')).toBeInTheDocument();
    expect(within(costo('Frijol').closest('td')!).queryByText(/En la orden/)).not.toBeInTheDocument();
    registrar();
    await waitFor(() => expect(api.receive).toHaveBeenCalled());
    expect(costosEnviados()).toEqual([14.25, 20]);
  });

  it.each([['', 'Escribe el costo'], ['abc', 'Escribe un número'], ['-3', 'No puede ser negativo'], ['1.23456', 'Usa hasta 4 decimales']])(
    'con «%s» no registra y dice por qué', async (texto, mensaje) => {
      await abrir(renglonDe(1, 'Arroz', '13.5'));
      escribir('Arroz', texto);
      registrar();
      expect(within(costo('Arroz').closest('td')!).getByRole('alert')).toHaveTextContent(mensaje);
      expect(costo('Arroz')).toHaveAttribute('aria-invalid', 'true');
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Arroz'));
      expect(api.receive).not.toHaveBeenCalled();
    });

  it('en 0 pide confirmar que es bonificación', async () => {
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await abrir(renglonDe(1, 'Arroz', '0'), renglonDe(2, 'Frijol', '20'));
    expect(costo('Arroz').value).toBe('0');
    registrar();
    expect(confirmar).toHaveBeenCalledWith(expect.stringContaining('Arroz'));
    expect(confirmar.mock.calls[0][0]).not.toContain('Frijol');
    expect(api.receive).not.toHaveBeenCalled();
    confirmar.mockReturnValue(true);
    registrar();
    await waitFor(() => expect(api.receive).toHaveBeenCalled());
    expect(costosEnviados()).toEqual([0, 20]);
  });

  it('el costo de lo que no se va a recibir no estorba', async () => {
    await abrir(renglonDe(1, 'Arroz', '13.5'));
    escribir('Arroz', '');
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '0' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('enseña el detalle del rechazo del servidor', async () => {
    api.receive.mockRejectedValue({ response: { data: { message: 'Error de validación', errors: ['El costo no puede ser negativo'] } } });
    await abrir(renglonDe(1, 'Arroz', '13.5'));
    registrar();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('El costo no puede ser negativo'));
  });
});

describe('Recepción: lo que no llegó', () => {
  const aRecibir = (de: string, value: string) =>
    fireEvent.change(screen.getByRole('spinbutton', { name: `A recibir de ${de}` }), { target: { value } });
  const productosEnviados = () => (api.receive.mock.calls[0][0] as any).items.map((i: any) => i.productoId);

  it('un renglón en 0 no se manda: se recibe el resto', async () => {
    await abrir(renglonDe(1, 'Arroz', '13.5'), renglonDe(2, 'Frijol', '20'));
    aRecibir('Frijol', '0');
    registrar();
    await waitFor(() => expect(api.receive).toHaveBeenCalled());
    expect(productosEnviados()).toEqual([1]);
  });

  it('si todo está en 0, no registra y lo dice', async () => {
    await abrir(renglonDe(1, 'Arroz', '13.5'));
    aRecibir('Arroz', '0');
    registrar();
    expect(toast.error).toHaveBeenCalledWith('Captura al menos una cantidad a recibir');
    expect(api.receive).not.toHaveBeenCalled();
  });

  it('también lista las órdenes recibidas a medias, para recibir lo que falta', async () => {
    await abrir(renglonDe(1, 'Arroz', '13.5'));
    expect(api.orders).toHaveBeenCalledWith(expect.objectContaining({ estatus: 'APROBADA,RECIBIDA_PARCIAL' }));
  });
});
