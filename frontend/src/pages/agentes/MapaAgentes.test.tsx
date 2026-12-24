import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { agentesApi, purchasesApi } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import MapaAgentes, { type Nodo } from './MapaAgentes';
import AgentesPage from './AgentesPage';
import { fechaHora } from './PanelDepartamento';
import toast from 'react-hot-toast';

vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

vi.mock('@/services/api', () => ({
  authApi: {},
  agentesApi: {
    mapa: vi.fn(), porAutorizar: vi.fn(), departamento: vi.fn(), revisar: vi.fn(),
    pausarTodos: vi.fn(), estado: vi.fn(), parametros: vi.fn(), reintentar: vi.fn(),
  },
  purchasesApi: { approveOrder: vi.fn(), cancelOrder: vi.fn() },
}));

const nodo = (clave: string, nombre: string, extra: Partial<Nodo> = {}): Nodo => ({
  clave, nombre, tieneAgente: true, activo: true, parametros: {}, pendientes: 0, trabajando: false, errores: 0, ultimaAccion: null, ...extra,
});

const nodos = [
  nodo('VENTAS', 'Ventas', { tieneAgente: false, activo: false }),
  nodo('ALMACEN', 'Almacén', { activo: false, parametros: { diasEspera: 7, maximoProductos: 50 } }),
  nodo('COMPRAS', 'Compras'),
  nodo('FINANZAS', 'Finanzas'),
  nodo('DIRECCION', 'Dirección', { tieneAgente: false, activo: false, pendientes: 2 }),
];
const conexiones = [
  { origen: 'ALMACEN', destino: 'COMPRAS', activa: true },
  { origen: 'COMPRAS', destino: 'FINANZAS', activa: true },
  { origen: 'FINANZAS', destino: 'DIRECCION', activa: false },
];

const orden = {
  ordenId: 8, folio: 'OC-202612-000007', proveedor: 'Abarrotes La Central', almacen: 'Bodega central',
  total: 12400, dictamen: 'CON_RESERVA', explicacion: 'Quedan $2,600.00.', disponible: 15000, queda: 2600, revisadaAt: '2026-12-22T15:30:00.000Z',
  renglones: [{ descripcion: 'Arroz 1 kg', cantidad: 500, costoUnitario: 24.8, total: 12400 }],
  sinProveedor: [{ productoId: 9, descripcion: 'Sal 1 kg' }], sinCosto: [],
};

const usuario = (...permisos: string[]) => ({
  id: 1, username: 'u', email: '', nombre: 'U', apellidos: '', estatus: 'ACTIVO',
  roles: [{ id: 2, nombre: 'Dirección', nivel: 5, permisos: permisos.map((nombre) => ({ nombre })) }],
}) as any;

function dibujarMapa(onSeleccionar = vi.fn()) {
  return render(
    <MapaAgentes nodos={nodos} conexiones={conexiones} porAutorizar={2} seleccionado="ALMACEN" onSeleccionar={onSeleccionar} />,
  );
}

function dibujarPagina(...permisos: string[]) {
  useAuthStore.setState({ user: usuario(...permisos) });
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cliente}>
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><AgentesPage /></MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.mocked(agentesApi.mapa).mockResolvedValue({
    data: { ia: 'no', disponible: true, nodos, conexiones, almacenes: [{ id: 1, nombre: 'Bodega central', sucursal: 'Matriz' }], porAutorizar: 1 },
  } as any);
  vi.mocked(agentesApi.porAutorizar).mockResolvedValue({ data: [orden] } as any);
  vi.mocked(agentesApi.departamento).mockResolvedValue({ data: { tareas: [], bitacora: [] } } as any);
  vi.mocked(purchasesApi.approveOrder).mockResolvedValue({ data: {} } as any);
  vi.mocked(purchasesApi.cancelOrder).mockResolvedValue({ data: {} } as any);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('MapaAgentes', () => {
  it('dibuja un botón por nodo y una línea por conexión activa', () => {
    const { container } = dibujarMapa();
    expect(screen.getAllByRole('button')).toHaveLength(5);
    expect(container.querySelectorAll('svg line[data-conexion]')).toHaveLength(2);
  });

  it('dice qué nodo no tiene agente y cuál está en pausa', () => {
    dibujarMapa();
    expect(screen.getByRole('button', { name: /Ventas.*Sin agente todavía/ })).toBeInTheDocument();
    const almacen = screen.getByRole('button', { name: /Almacén.*En pausa/ });
    expect(almacen).toHaveAttribute('aria-pressed', 'true');
    expect(almacen).toHaveTextContent('En pausa');
  });

  it('Dirección muestra el número por autorizar', () => {
    dibujarMapa();
    expect(screen.getByRole('button', { name: /Dirección.*2 por autorizar/ })).toHaveTextContent('2 por autorizar');
  });

  it('al elegir un nodo avisa su clave; son botones nativos, así que Enter también sirve', () => {
    const onSeleccionar = vi.fn();
    dibujarMapa(onSeleccionar);
    const almacen = screen.getByRole('button', { name: /Almacén/ });
    expect(almacen.tagName).toBe('BUTTON');
    fireEvent.click(almacen);
    expect(onSeleccionar).toHaveBeenCalledWith('ALMACEN');
  });
});

describe('AgentesPage', () => {
  it('rechazar exige un motivo escrito', async () => {
    dibujarPagina('agentes.read', 'purchases.cancel');
    fireEvent.click(await screen.findByRole('button', { name: 'Rechazar' }));
    const dialogo = screen.getByRole('dialog', { name: /Rechazar/ });
    const confirmar = within(dialogo).getByRole('button', { name: 'Rechazar orden' });
    const motivo = within(dialogo).getByLabelText(/Motivo/);
    expect(motivo).toHaveFocus();
    fireEvent.change(motivo, { target: { value: '   ' } });
    expect(confirmar).toBeDisabled();
    fireEvent.change(motivo, { target: { value: ' Muy caro ' } });
    fireEvent.click(confirmar);
    await waitFor(() => expect(purchasesApi.cancelOrder).toHaveBeenCalledWith(8, 'Muy caro'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('autorizar llama approveOrder sólo después de confirmar', async () => {
    dibujarPagina('agentes.read', 'purchases.approve');
    fireEvent.click(await screen.findByRole('button', { name: 'Autorizar' }));
    const dialogo = screen.getByRole('dialog', { name: /Autorizar/ });
    expect(dialogo).toHaveTextContent('Abarrotes La Central');
    expect(dialogo).toHaveTextContent('$12,400.00');
    expect(dialogo).toHaveTextContent('Queda justo');
    expect(purchasesApi.approveOrder).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(purchasesApi.approveOrder).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Autorizar' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sí, autorizar' }));
    await waitFor(() => expect(purchasesApi.approveOrder).toHaveBeenCalledWith(8));
    await waitFor(() => expect(agentesApi.porAutorizar).toHaveBeenCalledTimes(2));
  });

  it('sin permiso no hay botones que muevan nada', async () => {
    dibujarPagina('agentes.read');
    await screen.findByText('OC-202612-000007');
    await waitFor(() => expect(agentesApi.departamento).toHaveBeenCalledWith('ALMACEN'));
    for (const nombre of [/Autorizar/, /Rechazar/, /Revisar ahora/, /Pausar todos/, /Guardar/]) {
      expect(screen.queryByRole('button', { name: nombre })).not.toBeInTheDocument();
    }
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it('el refresco no pisa un parámetro que se está escribiendo', async () => {
    dibujarPagina('agentes.read', 'agentes.update');
    const dias = await screen.findByLabelText(/Días antes de volver a pedir/);
    fireEvent.change(dias, { target: { value: '3' } });
    vi.mocked(agentesApi.mapa).mockResolvedValue({
      data: {
        ia: 'ollama', disponible: true, conexiones, almacenes: [], porAutorizar: 1,
        nodos: nodos.map((n) => (n.clave === 'ALMACEN' ? { ...n, parametros: { diasEspera: 9, maximoProductos: 20 } } : n)),
      },
    } as any);
    // Pausar todos refresca las consultas, como el intervalo
    vi.mocked(agentesApi.pausarTodos).mockResolvedValue({ data: {} } as any);
    fireEvent.click(screen.getByRole('button', { name: 'Pausar todos' }));
    await waitFor(() => expect(screen.getByLabelText(/Máximo de productos/)).toHaveValue(20));
    expect(dias).toHaveValue(3);
  });

  it('dice cuándo opinó Finanzas y que no cuenta otras órdenes, en la lista y al confirmar', async () => {
    dibujarPagina('agentes.read', 'purchases.approve');
    const aviso = `Opinión del ${fechaHora(orden.revisadaAt)}; no cuenta otras órdenes por autorizar.`;
    expect(await screen.findByText(aviso)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Autorizar' }));
    expect(within(screen.getByRole('dialog')).getByText(aviso)).toBeInTheDocument();
  });

  it('una orden sin dictamen no dice cuándo se opinó', async () => {
    vi.mocked(agentesApi.porAutorizar).mockResolvedValue({ data: [{ ...orden, dictamen: null, revisadaAt: null }] } as any);
    dibujarPagina('agentes.read');
    await screen.findByText('Sin dictamen');
    expect(screen.queryByText(/Opinión del/)).not.toBeInTheDocument();
  });

  it('lista lo que no se pudo pedir y enlaza cada producto a Resurtido', async () => {
    vi.mocked(agentesApi.departamento).mockResolvedValue({
      data: {
        tareas: [],
        bitacora: [{
          id: 1, almacen: 'Bodega central', accion: 'Solicitud SOL-1 cancelada', explicacion: 'x', origen: 'REGLAS', createdAt: '2026-12-22T15:30:00.000Z',
          datos: { ordenIds: [], sinProveedor: [{ productoId: 4, descripcion: 'Vela blanca' }], sinCosto: [{ productoId: 5, descripcion: 'Cerillos' }] },
        }],
      },
    } as any);
    dibujarPagina('agentes.read', 'products.read');
    fireEvent.click(await screen.findByRole('button', { name: /^Compras/ }));
    expect(await screen.findByText('Vela blanca')).toBeInTheDocument();
    expect(screen.getByText('Cerillos')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /OC-202612-000007/ }));
    expect(screen.getByText('Sal 1 kg')).toBeInTheDocument();
    for (const nombre of ['Vela blanca', 'Cerillos', 'Sal 1 kg']) {
      expect(screen.getByRole('link', { name: nombre })).toHaveAttribute('href', `/products/resurtido?q=${new URLSearchParams({ q: nombre }).toString().slice(2)}`);
    }
  });

  it('sin permiso para ver productos, lo que falta va sin enlace', async () => {
    dibujarPagina('agentes.read');
    fireEvent.click(await screen.findByRole('button', { name: /OC-202612-000007/ }));
    expect(screen.getByText('Sal 1 kg')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sal 1 kg' })).not.toBeInTheDocument();
  });

  it('avisa que hay un proveedor más barato, en la orden y al confirmar', async () => {
    const masBaratos = [{ productoId: 1, descripcion: 'Arroz 1 kg', proveedor: 'El Sol', costo: 20, costoElegido: 24.8 }];
    vi.mocked(agentesApi.porAutorizar).mockResolvedValue({ data: [{ ...orden, masBaratos }] } as any);
    dibujarPagina('agentes.read', 'purchases.approve');
    const aviso = 'Arroz 1 kg con El Sol a $20.00 (en esta orden, $24.80)';
    expect(await screen.findByText(aviso)).toBeInTheDocument();
    expect(screen.getByText('Más barato con otro proveedor:')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Autorizar' }));
    expect(within(screen.getByRole('dialog')).getByText(aviso)).toBeInTheDocument();
  });

  it.each([['ALMACEN', /Días antes de volver a pedir/], ['FINANZAS', /Días de cuentas por pagar/]])('%s no acepta más de 365 días', async (clave, etiqueta) => {
    dibujarPagina('agentes.read', 'agentes.update');
    fireEvent.click(await screen.findByRole('button', { name: clave === 'ALMACEN' ? /^Almacén/ : /^Finanzas/ }));
    const dias = screen.getByLabelText(etiqueta);
    fireEvent.change(dias, { target: { value: '366' } });
    expect(screen.getByRole('button', { name: 'Guardar ajustes' })).toBeDisabled();
    fireEvent.change(dias, { target: { value: '365' } });
    expect(screen.getByRole('button', { name: 'Guardar ajustes' })).toBeEnabled();
  });

  describe('Revisar ahora con un agente en pausa', () => {
    const con = (pausados: string[], pendientes: string[] = []) => vi.mocked(agentesApi.mapa).mockResolvedValue({
      data: {
        ia: 'no', disponible: true, conexiones, almacenes: [{ id: 1, nombre: 'Bodega central', sucursal: 'Matriz' }], porAutorizar: 0,
        nodos: nodos.map((n) => ({ ...n, activo: n.tieneAgente && !pausados.includes(n.clave), pendientes: pendientes.includes(n.clave) ? 1 : 0 })),
      },
    } as any);
    const revisar = async (data: any) => {
      vi.mocked(agentesApi.revisar).mockResolvedValue({ data } as any);
      dibujarPagina('agentes.read', 'agentes.update');
      fireEvent.click(await screen.findByRole('button', { name: 'Revisar ahora' }));
    };

    it.each([['COMPRAS', 'Compras'], ['FINANZAS', 'Finanzas']])('si la revisión en curso está detenida en %s, lo dice', async (clave, nombre) => {
      con([clave], [clave]);
      await revisar({ flujoId: 1, nuevo: false, departamento: clave });
      await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`Ya hay una revisión.*espera al agente de ${nombre}, que está en pausa`))));
      expect(screen.getByRole('status')).toHaveTextContent(`el agente de ${nombre}`);
    });

    it('si es nueva y un departamento de más adelante está en pausa, avisa dónde se detendrá', async () => {
      con(['FINANZAS']);
      await revisar({ flujoId: 1, nuevo: true, departamento: 'ALMACEN' });
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/Revisión pedida.*se detendrá.*Finanzas/)));
    });

    it('si ya pasó por el que está en pausa, no lo menciona', async () => {
      con(['ALMACEN']);
      await revisar({ flujoId: 1, nuevo: false, departamento: 'COMPRAS' });
      await waitFor(() => expect(toast).toHaveBeenCalledWith('Ya hay una revisión en curso para ese almacén.'));
    });
  });

  it('sin almacenes no deja revisar y dice por qué', async () => {
    vi.mocked(agentesApi.mapa).mockResolvedValue({
      data: { ia: 'ollama', disponible: true, nodos, conexiones, almacenes: [], porAutorizar: 0 },
    } as any);
    dibujarPagina('agentes.read', 'agentes.update');
    expect(await screen.findByRole('button', { name: 'Revisar ahora' })).toBeDisabled();
    expect(screen.getByText(/No hay almacenes que revisar/)).toBeInTheDocument();
  });

  it('en una tienda sólo dice dónde trabajan los agentes', async () => {
    vi.mocked(agentesApi.mapa).mockResolvedValue({
      data: { ia: 'no', disponible: false, nodos: [], conexiones: [], almacenes: [], porAutorizar: 0 },
    } as any);
    dibujarPagina('agentes.read');
    expect(await screen.findByText('Los agentes trabajan en el servidor principal')).toBeInTheDocument();
    expect(agentesApi.porAutorizar).not.toHaveBeenCalled();
    expect(agentesApi.departamento).not.toHaveBeenCalled();
  });
});
