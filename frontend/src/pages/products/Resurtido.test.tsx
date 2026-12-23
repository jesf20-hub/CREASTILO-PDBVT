import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { providersApi, resurtidoApi } from '@/services/api';
import toast from 'react-hot-toast';
import { useAuthStore } from '@/stores/authStore';
import ResurtidoPage from './ResurtidoPage';
import ResurtidoCard from './ResurtidoCard';

vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

vi.mock('@/services/api', () => ({
  authApi: {},
  providersApi: { list: vi.fn() },
  resurtidoApi: {
    list: vi.fn(), almacenes: vi.fn(), detalle: vi.fn(),
    guardarProveedor: vi.fn(), quitarProveedor: vi.fn(), guardarMinimos: vi.fn(),
  },
}));

const usuario = (...permisos: string[]) => ({
  id: 1, username: 'u', email: '', nombre: 'U', apellidos: '', estatus: 'ACTIVO',
  roles: [{ id: 2, nombre: 'Compras', nivel: 5, permisos: permisos.map((nombre) => ({ nombre })) }],
}) as any;

const la = (proveedorId: number, razonSocial: string, preferido = false, costo = 0) => ({ proveedorId, razonSocial, preferido, costo });

const fila = (productoId: number, descripcion: string, extra: Record<string, unknown> = {}) => ({
  productoId, codigoInterno: `C${productoId}`, descripcion, unidad: 'Pieza', precioCompra: 10,
  existencia: 3, puntoReorden: 0, existenciaMaxima: 0, proveedores: [] as ReturnType<typeof la>[], ...extra,
});

const pagina = (data: unknown[], extra: Record<string, unknown> = {}) =>
  ({ data: { data, total: data.length, page: 1, limit: 20, totalPages: data.length ? 1 : 0, soloLectura: false, ...extra } });

const detalle = (proveedores: unknown[] = [], almacenes: unknown[] = []) => ({ data: { proveedores, almacenes } });

const api = vi.mocked(resurtidoApi);
let ubicacion = '';
function Ubicacion() {
  const l = useLocation();
  ubicacion = l.pathname + l.search;
  return null;
}

const montar = (nodo: JSX.Element, ruta = '/products/resurtido') => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 120_000 } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[ruta]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>{nodo}<Ubicacion /></MemoryRouter>
    </QueryClientProvider>,
  );
};

const renglon = (nombre: string) => screen.getByText(nombre).closest('tr')!;
const campo = (etiqueta: string) => screen.getByRole('textbox', { name: etiqueta }) as HTMLInputElement;
const escribir = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });
const salir = (input: HTMLElement) => fireEvent.blur(input);

beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.setState({ user: usuario('products.read', 'products.update', 'providers.read') });
  api.almacenes.mockResolvedValue({ data: [
    { id: 1, nombre: 'Bodega', sucursal: 'Centro', soloLectura: false },
    { id: 2, nombre: 'Norte', sucursal: 'Norte', soloLectura: true },
  ] } as any);
  api.list.mockResolvedValue(pagina([fila(1, 'Arroz'), fila(2, 'Frijol')]) as any);
  api.detalle.mockResolvedValue(detalle() as any);
  api.guardarMinimos.mockResolvedValue({ data: {} } as any);
  api.guardarProveedor.mockResolvedValue({ data: {} } as any);
  api.quitarProveedor.mockResolvedValue({ data: {} } as any);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('Pantalla Resurtido: la tabla', () => {
  it('lee almacén, filtro, búsqueda y página de la URL', async () => {
    montar(<ResurtidoPage />, '/products/resurtido?almacen=2&filtro=sin-proveedor&q=arr&page=3');
    await waitFor(() => expect(api.list).toHaveBeenCalledWith({ almacenId: 2, search: 'arr', filtro: 'sin-proveedor', page: 3, limit: 20 }));
  });

  it('en «Todos» no manda filtro ni búsqueda', async () => {
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    expect(api.list).toHaveBeenCalledWith({ almacenId: 1, page: 1, limit: 20 });
  });

  it('el filtro, el almacén y la búsqueda quedan en la URL y regresan a la primera página', async () => {
    api.list.mockResolvedValue(pagina([fila(1, 'Arroz')], { page: 2, totalPages: 3, total: 41 }) as any);
    montar(<ResurtidoPage />, '/products/resurtido?page=2');
    await screen.findByText('Arroz');
    fireEvent.click(screen.getByRole('button', { name: 'Sin punto de reorden' }));
    expect(ubicacion).toBe('/products/resurtido?filtro=sin-reorden');
    fireEvent.change(screen.getByRole('combobox', { name: 'Almacén' }), { target: { value: '2' } });
    expect(ubicacion).toContain('almacen=2');
    escribir(screen.getByRole('searchbox', { name: 'Buscar producto' }), 'sal de mesa');
    await waitFor(() => expect(ubicacion).toContain('q=sal+de+mesa'));
    expect(ubicacion).not.toContain('page');
  });

  it('señala lo que falta y explica «Llenar hasta»', async () => {
    api.list.mockResolvedValue(pagina([
      fila(1, 'Arroz'),
      fila(2, 'Frijol', { puntoReorden: 5, existenciaMaxima: 20, proveedores: [la(7, 'La Central', true, 12)] }),
    ]) as any);
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    expect(within(renglon('Arroz')).getByText('Falta proveedor')).toBeInTheDocument();
    expect(within(renglon('Arroz')).getByText('Falta')).toBeInTheDocument();
    expect(within(renglon('Frijol')).queryByText(/Falta/)).not.toBeInTheDocument();
    expect(screen.getByText(/vacío o en 0, se llena hasta el doble/)).toBeInTheDocument();
    expect(screen.getByText(/se le pide al más barato/)).toBeInTheDocument();
    expect(screen.getByText(/se prefiere a otro que sí lo tenga \(entre tus preferidos, si marcaste alguno\)/)).toBeInTheDocument();
  });

  it('dice que el costo va sin IVA y en qué unidad', async () => {
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    expect(screen.getByRole('columnheader', { name: 'Proveedores y costo sin IVA, por unidad' })).toBeInTheDocument();
    expect(screen.getByText(/El costo va sin IVA y por la unidad de medida del producto/)).toBeInTheDocument();
    expect(within(renglon('Arroz')).getByText('Pieza')).toBeInTheDocument();
  });

  it('avisa cuando «Llenar hasta» guardado es menor que «Pedir cuando baje a»', async () => {
    api.list.mockResolvedValue(pagina([
      fila(1, 'Arroz', { puntoReorden: 10, existenciaMaxima: 4 }),
      fila(2, 'Frijol', { puntoReorden: 10, existenciaMaxima: 10 }),
      fila(3, 'Sal', { puntoReorden: 10 }),
    ]) as any);
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    expect(within(campo('Llenar hasta de Arroz').closest('td')!).getByText(/Es menor que «Pedir cuando baje a»: se llenará al doble \(20\)/)).toBeInTheDocument();
    expect(screen.getAllByText(/se llenará al doble/)).toHaveLength(1);
  });

  it('pagina', async () => {
    api.list.mockResolvedValue(pagina([fila(1, 'Arroz')], { total: 41, totalPages: 3 }) as any);
    montar(<ResurtidoPage />);
    await screen.findByText('Página 1 de 3');
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    await waitFor(() => expect(api.list).toHaveBeenLastCalledWith({ almacenId: 1, page: 2, limit: 20 }));
  });
});

describe('Pantalla Resurtido: mínimo y máximo', () => {
  it('guarda al salir de la celda, sin volver a pedir la lista ni mover el renglón, aunque deje de cumplir el filtro', async () => {
    api.detalle.mockResolvedValue(detalle([], [{ almacenId: 1, existencia: 3, puntoReorden: 5, existenciaMaxima: 0 }]) as any);
    montar(<ResurtidoPage />, '/products/resurtido?filtro=sin-reorden');
    await screen.findByText('Arroz');
    escribir(campo('Pedir cuando baje a de Frijol'), '8');
    escribir(campo('Pedir cuando baje a de Arroz'), '5');
    salir(campo('Pedir cuando baje a de Arroz'));
    await waitFor(() => expect(api.guardarMinimos).toHaveBeenCalledWith(1, 1, { puntoReorden: 5, existenciaMaxima: 0 }));
    await waitFor(() => expect(within(renglon('Arroz')).queryByText('Falta')).not.toBeInTheDocument());
    expect(campo('Pedir cuando baje a de Arroz').value).toBe('5');
    // Lo escrito y no guardado en otra celda sigue ahí
    expect(campo('Pedir cuando baje a de Frijol').value).toBe('8');
    expect(api.list).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('row').map((r) => r.textContent)).toEqual([
      expect.stringContaining('Producto'), expect.stringContaining('Arroz'), expect.stringContaining('Frijol'),
    ]);
  });

  it('guarda con Enter y Escape cancela', async () => {
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    const min = campo('Pedir cuando baje a de Arroz');
    escribir(min, '9');
    fireEvent.keyDown(min, { key: 'Escape' });
    expect(min.value).toBe('');
    salir(min);
    expect(api.guardarMinimos).not.toHaveBeenCalled();
    escribir(min, '2.5');
    fireEvent.keyDown(min, { key: 'Enter' });
    await waitFor(() => expect(api.guardarMinimos).toHaveBeenCalledWith(1, 1, { puntoReorden: 2.5, existenciaMaxima: 0 }));
  });

  it.each([['abc', 'Escribe un número'], ['-2', 'No puede ser negativo'], ['1.23456', 'Usa hasta 4 decimales'], ['10000000', 'No puede ser mayor que 9,999,999']])(
    'con «%s» avisa junto a la celda, no guarda y conserva lo escrito', async (texto, mensaje) => {
      montar(<ResurtidoPage />);
      await screen.findByText('Arroz');
      const min = campo('Pedir cuando baje a de Arroz');
      escribir(min, texto);
      salir(min);
      expect(await within(min.closest('td')!).findByRole('alert')).toHaveTextContent(mensaje);
      expect(min.value).toBe(texto);
      expect(min).toHaveAttribute('aria-invalid', 'true');
      expect(api.guardarMinimos).not.toHaveBeenCalled();
    });

  it('si el servidor rechaza, el error sale junto a la celda y al corregir la otra se mandan las dos', async () => {
    api.list.mockResolvedValue(pagina([fila(1, 'Arroz', { puntoReorden: 2, existenciaMaxima: 5 })]) as any);
    api.guardarMinimos.mockRejectedValueOnce({ response: { data: { message: '«Llenar hasta» no puede ser menor que «Pedir cuando baje a»' } } });
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    const min = campo('Pedir cuando baje a de Arroz');
    const max = campo('Llenar hasta de Arroz');
    escribir(min, '10');
    salir(min);
    expect(await within(min.closest('td')!).findByRole('alert')).toHaveTextContent('no puede ser menor');
    expect(min.value).toBe('10');
    escribir(max, '40');
    salir(max);
    await waitFor(() => expect(api.guardarMinimos).toHaveBeenLastCalledWith(1, 1, { puntoReorden: 10, existenciaMaxima: 40 }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('muestra el detalle de `errors[]`', async () => {
    api.guardarMinimos.mockRejectedValue({ response: { data: { message: 'Error de validación', errors: ['El número no sirve'] } } });
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    const min = campo('Pedir cuando baje a de Arroz');
    escribir(min, '1');
    salir(min);
    expect(await screen.findByRole('alert')).toHaveTextContent('El número no sirve');
  });

  it('dos celdas seguidas se guardan en orden y la segunda lleva ambas', async () => {
    let soltar!: () => void;
    api.guardarMinimos.mockImplementationOnce(() => new Promise<any>((ok) => { soltar = () => ok({ data: {} }); }));
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    const min = campo('Pedir cuando baje a de Arroz');
    const max = campo('Llenar hasta de Arroz');
    escribir(min, '10');
    salir(min);
    escribir(max, '40');
    salir(max);
    await waitFor(() => expect(api.guardarMinimos).toHaveBeenCalledTimes(1));
    soltar();
    await waitFor(() => expect(api.guardarMinimos).toHaveBeenLastCalledWith(1, 1, { puntoReorden: 10, existenciaMaxima: 40 }));
    await waitFor(() => expect(max.value).toBe('40'));
    expect(min.value).toBe('10');
  });

  it('sucursal con servidor propio: sólo lectura, con el motivo', async () => {
    api.list.mockResolvedValue(pagina([fila(1, 'Arroz')], { soloLectura: true }) as any);
    montar(<ResurtidoPage />, '/products/resurtido?almacen=2');
    await screen.findByText('Arroz');
    expect(screen.getByText(/tiene su propio servidor: .*se capturan en la tienda/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Pedir cuando baje a/ })).not.toBeInTheDocument();
    // Los proveedores son del producto, no de la sucursal
    expect(screen.getByRole('button', { name: 'Agregar proveedor a Arroz' })).toBeInTheDocument();
  });

  it('sin permiso para cambiar no hay ningún control de edición', async () => {
    useAuthStore.setState({ user: usuario('products.read') });
    api.list.mockResolvedValue(pagina([fila(1, 'Arroz', { puntoReorden: 4, proveedores: [la(7, 'La Central', true, 12)] })]) as any);
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    expect(screen.getByText(/No tienes permiso para cambiar/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Agregar|Quitar/ })).not.toBeInTheDocument();
    expect(within(renglon('Arroz')).getByText('La Central')).toBeInTheDocument();
    expect(within(renglon('Arroz')).getByText('$12.00')).toBeInTheDocument();
  });

  it('al terminar renglones bajo un filtro, avanzar primero trae los que faltan sin saltárselos', async () => {
    api.list.mockResolvedValue(pagina([fila(1, 'Arroz')], { total: 41, totalPages: 3 }) as any);
    api.detalle.mockResolvedValue(detalle([], [{ almacenId: 1, existencia: 3, puntoReorden: 5, existenciaMaxima: 0 }]) as any);
    montar(<ResurtidoPage />, '/products/resurtido?filtro=sin-reorden');
    await screen.findByText('Arroz');
    escribir(campo('Pedir cuando baje a de Arroz'), '5');
    salir(campo('Pedir cuando baje a de Arroz'));
    fireEvent.click(await screen.findByRole('button', { name: 'Ver los que faltan' }));
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(2));
    expect(api.list).toHaveBeenLastCalledWith({ almacenId: 1, filtro: 'sin-reorden', page: 1, limit: 20 });
  });
});

describe('Proveedores de un producto', () => {
  const conDos = () => api.list.mockResolvedValue(pagina([
    fila(1, 'Arroz', { proveedores: [la(7, 'La Central', true, 12), la(8, 'El Sol', true, 0)] }),
  ]) as any);

  it('señala a quién se le pide según el orden de la API y el preferido sin costo', async () => {
    conDos();
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    const primero = screen.getByRole('listitem', { name: 'La Central' });
    const segundo = screen.getByRole('listitem', { name: 'El Sol' });
    expect(within(primero).getByText('Se le pide a este')).toBeInTheDocument();
    expect(within(segundo).queryByText('Se le pide a este')).not.toBeInTheDocument();
    expect(within(segundo).getByText('Falta costo')).toBeInTheDocument();
  });

  it('guarda sólo el costo que se cambió; quién gana sigue a la API sin reacomodar la lista', async () => {
    conDos();
    api.detalle.mockResolvedValue(detalle([la(8, 'El Sol', true, 9), la(7, 'La Central', true, 12)]) as any);
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    const costo = campo('Costo de El Sol para Arroz');
    salir(costo);
    expect(api.guardarProveedor).not.toHaveBeenCalled();
    escribir(costo, '9');
    salir(costo);
    await waitFor(() => expect(api.guardarProveedor).toHaveBeenCalledWith(1, 8, { costo: 9 }));
    await waitFor(() => expect(within(screen.getByRole('listitem', { name: 'El Sol' })).getByText('Se le pide a este')).toBeInTheDocument());
    expect(screen.getAllByRole('listitem').map((li) => li.getAttribute('aria-label'))).toEqual(['La Central', 'El Sol']);
    expect(api.list).toHaveBeenCalledTimes(1);
  });

  it('marcar preferido manda sólo «preferido»', async () => {
    api.list.mockResolvedValue(pagina([fila(1, 'Arroz', { proveedores: [la(7, 'La Central', false, 12)] })]) as any);
    api.detalle.mockResolvedValue(detalle([la(7, 'La Central', true, 15)]) as any);
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Preferido: La Central para Arroz' }));
    await waitFor(() => expect(api.guardarProveedor).toHaveBeenCalledWith(1, 7, { preferido: true }));
    await waitFor(() => expect(screen.getByRole('checkbox')).toBeChecked());
    // El costo que llegó con una recepción se ve, sin haberlo pisado
    expect(campo('Costo de La Central para Arroz').value).toBe('15');
  });

  it('quitar pide confirmación', async () => {
    conDos();
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(false);
    api.detalle.mockResolvedValue(detalle([la(7, 'La Central', true, 12)]) as any);
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    fireEvent.click(screen.getByRole('button', { name: 'Quitar El Sol de Arroz' }));
    expect(api.quitarProveedor).not.toHaveBeenCalled();
    confirmar.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Quitar El Sol de Arroz' }));
    await waitFor(() => expect(api.quitarProveedor).toHaveBeenCalledWith(1, 8));
    await waitFor(() => expect(screen.queryByRole('listitem', { name: 'El Sol' })).not.toBeInTheDocument());
  });

  it('agrega buscando entre los activos, sin ofrecer los que ya tiene, y deja listo el costo', async () => {
    conDos();
    vi.mocked(providersApi.list).mockResolvedValue({ data: { data: [{ id: 7, razonSocial: 'La Central' }, { id: 9, razonSocial: 'Don Pepe' }] } } as any);
    api.detalle.mockResolvedValue(detalle([la(7, 'La Central', true, 12), la(8, 'El Sol', true, 0), la(9, 'Don Pepe')]) as any);
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    fireEvent.click(screen.getByRole('button', { name: 'Agregar proveedor a Arroz' }));
    escribir(screen.getByRole('searchbox', { name: 'Buscar proveedor para Arroz' }), 'don');
    await waitFor(() => expect(providersApi.list).toHaveBeenLastCalledWith({ search: 'don', estatus: 'ACTIVO', limit: 20 }));
    expect(screen.queryByRole('button', { name: 'La Central' })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Don Pepe' }));
    await waitFor(() => expect(api.guardarProveedor).toHaveBeenCalledWith(1, 9, {}));
    await waitFor(() => expect(campo('Costo de Don Pepe para Arroz')).toHaveFocus());
  });

  it('sin proveedores dados de alta manda a Proveedores', async () => {
    vi.mocked(providersApi.list).mockResolvedValue({ data: { data: [] } } as any);
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    fireEvent.click(screen.getByRole('button', { name: 'Agregar proveedor a Arroz' }));
    expect(await screen.findByRole('link', { name: 'Proveedores' })).toHaveAttribute('href', '/providers');
  });
});

describe('Tarjeta de Resurtido en la ficha', () => {
  const almacenes = [
    { almacenId: 1, nombre: 'Bodega', existencia: 4, puntoReorden: 2, existenciaMaxima: 8, soloLectura: false },
    { almacenId: 2, nombre: 'Norte', existencia: 0, puntoReorden: 0, existenciaMaxima: 0, soloLectura: true },
  ];

  it('muestra proveedores y mínimos por almacén, con sólo lectura donde toque', async () => {
    api.detalle.mockResolvedValue(detalle([la(7, 'La Central', true, 12)], almacenes) as any);
    montar(<ResurtidoCard productoId={1} descripcion="Arroz" unidad="Pieza" />);
    expect(await screen.findByRole('listitem', { name: 'La Central' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Proveedores y costo sin IVA por Pieza' })).toBeInTheDocument();
    expect(campo('Pedir cuando baje a en Bodega').value).toBe('2');
    expect(screen.queryByRole('textbox', { name: 'Pedir cuando baje a en Norte' })).not.toBeInTheDocument();
    expect(within(renglon('Norte')).getByText(/tiene su propio servidor/)).toBeInTheDocument();
  });

  it('guarda los mínimos del almacén', async () => {
    api.detalle.mockResolvedValue(detalle([], almacenes) as any);
    montar(<ResurtidoCard productoId={1} descripcion="Arroz" unidad="Pieza" />);
    const max = await screen.findByRole('textbox', { name: 'Llenar hasta en Bodega' });
    escribir(max, '');
    salir(max);
    await waitFor(() => expect(api.guardarMinimos).toHaveBeenCalledWith(1, 1, { puntoReorden: 2, existenciaMaxima: 0 }));
  });
});

/** Una respuesta que llega cuando la prueba lo diga. */
const pendiente = () => {
  let ok!: (v: unknown) => void;
  let mal!: (e: unknown) => void;
  const promesa = new Promise<any>((a, b) => { ok = a; mal = b; });
  return { promesa, ok, mal };
};
const rechazo = (message: string) => ({ response: { data: { message } } });
const avisos = () => vi.mocked(toast.error).mock.calls.map((c) => String(c[0]));

describe('Un guardado que no entró no se pierde de vista', () => {
  const dosPaginas = () => api.list.mockImplementation((({ page }: { page: number }) => Promise.resolve(
    pagina([page === 1 ? fila(1, 'Arroz') : fila(2, 'Frijol')], { total: 40, totalPages: 2 }),
  )) as any);
  const siguiente = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    await screen.findByText('Frijol');
  };

  it('al cambiar de página con un valor inválido avisa qué producto y qué campo', async () => {
    dosPaginas();
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    escribir(campo('Pedir cuando baje a de Arroz'), 'abc');
    salir(campo('Pedir cuando baje a de Arroz'));
    await screen.findByRole('alert');
    await siguiente();
    await waitFor(() => expect(avisos()).toEqual([expect.stringMatching(/«Pedir cuando baje a» de Arroz.*Escribe un número/)]));
  });

  it('si el servidor rechaza cuando la celda ya no está, avisa', async () => {
    dosPaginas();
    const envio = pendiente();
    api.guardarMinimos.mockReturnValue(envio.promesa);
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    escribir(campo('Llenar hasta de Arroz'), '4');
    salir(campo('Llenar hasta de Arroz'));
    await waitFor(() => expect(api.guardarMinimos).toHaveBeenCalled());
    await siguiente();
    expect(toast.error).not.toHaveBeenCalled();
    envio.mal(rechazo('No se pudo'));
    await waitFor(() => expect(avisos()).toEqual([expect.stringMatching(/«Llenar hasta» de Arroz.*No se pudo/)]));
  });

  it('también con el costo de un proveedor', async () => {
    api.list.mockImplementation((({ page }: { page: number }) => Promise.resolve(pagina(
      [page === 1 ? fila(1, 'Arroz', { proveedores: [la(7, 'La Central', true, 12)] }) : fila(2, 'Frijol')], { total: 40, totalPages: 2 },
    ))) as any);
    api.guardarProveedor.mockRejectedValue(rechazo('No se pudo'));
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    escribir(campo('Costo de La Central para Arroz'), '15');
    salir(campo('Costo de La Central para Arroz'));
    await screen.findByRole('alert');
    await siguiente();
    await waitFor(() => expect(avisos()).toEqual([expect.stringMatching(/costo de La Central para Arroz.*No se pudo/)]));
  });

  it('no avisa si lo pendiente sí se guardó después de cambiar de página', async () => {
    dosPaginas();
    const envio = pendiente();
    api.guardarMinimos.mockRejectedValueOnce(rechazo('no puede ser menor')).mockReturnValueOnce(envio.promesa);
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    escribir(campo('Pedir cuando baje a de Arroz'), '10');
    salir(campo('Pedir cuando baje a de Arroz'));
    await screen.findByRole('alert');
    escribir(campo('Llenar hasta de Arroz'), '40');
    salir(campo('Llenar hasta de Arroz'));
    await waitFor(() => expect(api.guardarMinimos).toHaveBeenCalledTimes(2));
    await siguiente();
    envio.ok({ data: {} });
    await waitFor(() => expect(api.detalle).toHaveBeenCalled());
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('Respuestas que llegan tarde', () => {
  it('una consulta vieja del producto no revierte a la nueva', async () => {
    api.list.mockResolvedValue(pagina([fila(1, 'Arroz', { proveedores: [la(7, 'La Central', true, 12), la(8, 'El Sol', true, 0)] })]) as any);
    const vieja = pendiente();
    api.detalle.mockReturnValueOnce(vieja.promesa)
      .mockResolvedValue(detalle([la(8, 'El Sol', true, 9), la(7, 'La Central', true, 13)]) as any);
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    escribir(campo('Costo de La Central para Arroz'), '13');
    salir(campo('Costo de La Central para Arroz'));
    await waitFor(() => expect(api.detalle).toHaveBeenCalledTimes(1));
    escribir(campo('Costo de El Sol para Arroz'), '9');
    salir(campo('Costo de El Sol para Arroz'));
    const ganaElSol = () => expect(within(screen.getByRole('listitem', { name: 'El Sol' })).getByText('Se le pide a este')).toBeInTheDocument();
    await waitFor(ganaElSol);
    vieja.ok(detalle([la(7, 'La Central', true, 13), la(8, 'El Sol', true, 0)]));
    await act(() => new Promise<void>((r) => { setTimeout(r, 20); }));
    ganaElSol();
    expect(campo('Costo de El Sol para Arroz').value).toBe('9');
  });

  it('«Ver los que faltan» no pisa con datos viejos lo que se guarda mientras carga', async () => {
    const vieja = pendiente();
    api.list.mockResolvedValueOnce(pagina([fila(1, 'Arroz'), fila(2, 'Frijol')]) as any)
      .mockReturnValueOnce(vieja.promesa)
      .mockResolvedValue(pagina([fila(2, 'Frijol', { puntoReorden: 7 })]) as any);
    montar(<ResurtidoPage />, '/products/resurtido?filtro=sin-reorden');
    await screen.findByText('Arroz');
    escribir(campo('Pedir cuando baje a de Arroz'), '5');
    salir(campo('Pedir cuando baje a de Arroz'));
    fireEvent.click(await screen.findByRole('button', { name: 'Ver los que faltan' }));
    escribir(campo('Pedir cuando baje a de Frijol'), '7');
    salir(campo('Pedir cuando baje a de Frijol'));
    await waitFor(() => expect(screen.queryByText('Arroz')).not.toBeInTheDocument());
    vieja.ok(pagina([fila(2, 'Frijol')]));
    await act(() => new Promise<void>((r) => { setTimeout(r, 20); }));
    expect(campo('Pedir cuando baje a de Frijol').value).toBe('7');
  });

  it('una vista que cargaba por primera vez al guardar se vuelve a pedir y no enseña lo viejo', async () => {
    const vieja = pendiente();
    const envio = pendiente();
    api.list.mockResolvedValueOnce(pagina([fila(1, 'Arroz', { existenciaMaxima: 40 })]) as any)
      .mockReturnValueOnce(vieja.promesa)
      .mockResolvedValue(pagina([fila(1, 'Arroz', { puntoReorden: 5, existenciaMaxima: 40 })]) as any);
    api.guardarMinimos.mockReturnValueOnce(envio.promesa);
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    escribir(campo('Pedir cuando baje a de Arroz'), '5');
    salir(campo('Pedir cuando baje a de Arroz'));
    await waitFor(() => expect(api.guardarMinimos).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Sin proveedor' }));
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(2));
    envio.ok({ data: {} });
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(3));
    vieja.ok(pagina([fila(1, 'Arroz', { existenciaMaxima: 40 })]));
    await waitFor(() => expect(campo('Pedir cuando baje a de Arroz').value).toBe('5'));
    // La otra celda no reenvía el valor viejo
    escribir(campo('Llenar hasta de Arroz'), '50');
    salir(campo('Llenar hasta de Arroz'));
    await waitFor(() => expect(api.guardarMinimos).toHaveBeenLastCalledWith(1, 1, { puntoReorden: 5, existenciaMaxima: 50 }));
  });

  it.each([['superada por otra no avisa', true], ['si es la última sí avisa', false]])('consulta que falla: %s', async (_, superada) => {
    api.list.mockResolvedValue(pagina([fila(1, 'Arroz')]) as any);
    const primera = pendiente();
    api.detalle.mockReturnValueOnce(primera.promesa)
      .mockResolvedValue(detalle([], [{ almacenId: 1, existencia: 3, puntoReorden: 6, existenciaMaxima: 0 }]) as any);
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    const min = campo('Pedir cuando baje a de Arroz');
    escribir(min, '5');
    salir(min);
    await waitFor(() => expect(api.detalle).toHaveBeenCalledTimes(1));
    if (superada) {
      // Otra parte de la pantalla guarda el mismo producto: aquí, un proveedor
      vi.mocked(providersApi.list).mockResolvedValue({ data: { data: [{ id: 9, razonSocial: 'Don Pepe' }] } } as any);
      fireEvent.click(screen.getByRole('button', { name: 'Agregar proveedor a Arroz' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Don Pepe' }));
      await waitFor(() => expect(api.detalle).toHaveBeenCalledTimes(2));
    }
    primera.mal(rechazo('Se cayó'));
    await act(() => new Promise<void>((r) => { setTimeout(r, 20); }));
    if (superada) expect(toast.error).not.toHaveBeenCalled();
    else expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Se guardó, pero no se pudo actualizar'));
  });
});

describe('Orden de los guardados y marcas de error', () => {
  it('quitar espera al costo pendiente, para que no reviva la liga', async () => {
    api.list.mockResolvedValue(pagina([fila(1, 'Arroz', { proveedores: [la(7, 'La Central', true, 12)] })]) as any);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const envio = pendiente();
    api.guardarProveedor.mockReturnValue(envio.promesa);
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    escribir(campo('Costo de La Central para Arroz'), '15');
    salir(campo('Costo de La Central para Arroz'));
    fireEvent.click(screen.getByRole('button', { name: 'Quitar La Central de Arroz' }));
    await act(() => new Promise<void>((r) => { setTimeout(r, 20); }));
    expect(api.quitarProveedor).not.toHaveBeenCalled();
    envio.ok({ data: {} });
    await waitFor(() => expect(api.quitarProveedor).toHaveBeenCalledWith(1, 7));
    await waitFor(() => expect(screen.queryByRole('listitem')).not.toBeInTheDocument());
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('si falla un guardado de dos celdas, las dos quedan marcadas', async () => {
    api.guardarMinimos.mockRejectedValue(rechazo('No se pudo'));
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    const min = campo('Pedir cuando baje a de Arroz');
    const max = campo('Llenar hasta de Arroz');
    escribir(min, '10');
    salir(min);
    await screen.findByRole('alert');
    escribir(max, '40');
    salir(max);
    await waitFor(() => expect(max).toHaveAttribute('aria-invalid', 'true'));
    expect(min).toHaveAttribute('aria-invalid', 'true');
    expect(min.value).toBe('10');
  });

  it.each([['con éxito', false], ['con error', true]])('Enter y después salir manda una sola petición (%s)', async (_, falla) => {
    if (falla) api.guardarMinimos.mockRejectedValue(rechazo('No se pudo'));
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    const min = campo('Pedir cuando baje a de Arroz');
    escribir(min, '5');
    fireEvent.keyDown(min, { key: 'Enter' });
    await waitFor(() => expect(api.guardarMinimos).toHaveBeenCalledTimes(1));
    if (falla) await screen.findByRole('alert');
    salir(min);
    await act(() => new Promise<void>((r) => { setTimeout(r, 20); }));
    expect(api.guardarMinimos).toHaveBeenCalledTimes(1);
    // Enter otra vez sí reintenta
    if (falla) {
      fireEvent.keyDown(min, { key: 'Enter' });
      await waitFor(() => expect(api.guardarMinimos).toHaveBeenCalledTimes(2));
    }
  });

  it('mientras se quita un proveedor, su costo y «Preferido» no se pueden tocar; si falla, vuelven', async () => {
    api.list.mockResolvedValue(pagina([fila(1, 'Arroz', { proveedores: [la(7, 'La Central', true, 12)] })]) as any);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const baja = pendiente();
    api.quitarProveedor.mockReturnValue(baja.promesa);
    montar(<ResurtidoPage />);
    await screen.findByText('Arroz');
    fireEvent.click(screen.getByRole('button', { name: 'Quitar La Central de Arroz' }));
    await waitFor(() => expect(api.quitarProveedor).toHaveBeenCalled());
    expect(campo('Costo de La Central para Arroz')).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'Preferido: La Central para Arroz' })).toBeDisabled();
    baja.mal(rechazo('No se pudo'));
    await waitFor(() => expect(campo('Costo de La Central para Arroz')).toBeEnabled());
    expect(screen.getByRole('checkbox', { name: 'Preferido: La Central para Arroz' })).toBeEnabled();
  });
});
