import { BadRequestException, HttpException, HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { MovilService, mensajeDe, validarDatos } from './movil.service';
import { PedidoMovilDto } from './movil.dto';
import { AutorizacionRequeridaException } from '../common/services/supervisor.service';

const UUID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function armar(permisos: string[]) {
  const ops = new Map<string, any>();
  const prisma: any = {
    usuario: {
      findUnique: jest.fn(async (q: any) => (q.select?.roles
        ? { roles: [{ rol: { estatus: 'ACTIVO', permisos: permisos.map((nombre) => ({ permiso: { nombre } })) } }] }
        : { sucursalId: 1 })),
    },
    operacionMovil: {
      create: jest.fn(async ({ data }: any) => {
        if (ops.has(data.uuid)) throw new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' });
        ops.set(data.uuid, { ...data, estatus: 'EN_PROCESO' });
      }),
      update: jest.fn(async ({ where, data }: any) => ops.set(where.uuid, { ...ops.get(where.uuid), ...data })),
      delete: jest.fn(async ({ where }: any) => ops.delete(where.uuid)),
      findUnique: jest.fn(async ({ where }: any) => ops.get(where.uuid) ?? null),
    },
    cliente: { findUnique: jest.fn(async () => ({ estatus: 'ACTIVO' })) },
    producto: { count: jest.fn(async (q: any) => q.where.id.in.length) },
    ruta: { findUnique: jest.fn(async () => ({ choferId: 7 })) },
    sucursal: { findFirst: jest.fn() },
  };
  const pedidos: any = { create: jest.fn(async () => ({ id: 50, folio: 'PED-1' })) };
  const rutas: any = {
    entregar: jest.fn(async () => ({ parada: {}, venta: { id: 90, folio: 'VT-9' } })),
    noEntregado: jest.fn(async () => ({ id: 3 })),
  };
  const visitas: any = { sinVenta: jest.fn(async () => ({ id: 11 })) };
  const precios: any = { resolver: jest.fn(async (d: any) => d.items.map((i: any) => ({ ...i, precio: 12.5 }))) };
  const s = new MovilService(prisma, pedidos, rutas, visitas, precios);
  return { s, ops, prisma, pedidos, rutas, visitas, precios };
}

const pedido = (n: number, fecha = '2026-12-22T10:00:00Z') => ({
  uuid: UUID(n), tipo: 'PEDIDO' as const, fecha, datos: { clienteId: 4, items: [{ productoId: 2, cantidad: 3 }] },
});

describe('MovilService.sincronizar', () => {
  it('aplica una vez y el reintento devuelve lo guardado', async () => {
    const { s, pedidos } = armar(['sales.create']);
    const [a] = await s.sincronizar(7, null, [pedido(1)]);
    expect(a).toMatchObject({ estado: 'APLICADA', referencia: { tipo: 'PEDIDO', id: 50, folio: 'PED-1' } });
    const [b] = await s.sincronizar(7, null, [pedido(1)]);
    expect(b).toMatchObject({ estado: 'APLICADA', duplicada: true, referencia: { id: 50 } });
    expect(pedidos.create).toHaveBeenCalledTimes(1);
  });

  it('el precio lo pone el servidor, no el teléfono', async () => {
    const { s, pedidos } = armar(['sales.create']);
    await s.sincronizar(7, null, [{ ...pedido(2), datos: { clienteId: 4, items: [{ productoId: 2, cantidad: 3, precioUnitario: 0.01 }] } } as any]);
    // precioUnitario no está en el DTO del celular: se rechaza por campo de más.
    expect(pedidos.create).not.toHaveBeenCalled();
    await s.sincronizar(7, null, [pedido(3)]);
    expect(pedidos.create.mock.calls[0][0].detalles).toEqual([{ productoId: 2, cantidad: 3, precioUnitario: 12.5 }]);
    expect(pedidos.create.mock.calls[0][0].vendedorId).toBe(7);
  });

  it('regla de negocio: RECHAZADA y guardada (no se reintenta)', async () => {
    const { s, ops, rutas } = armar(['rutas.deliver']);
    rutas.entregar.mockRejectedValueOnce(new BadRequestException('Esta parada ya se atendió'));
    const op = { uuid: UUID(4), tipo: 'ENTREGA' as const, fecha: '2026-12-22T10:00:00Z', datos: { rutaId: 1, paradaId: 2, tipoVenta: 'CONTADO' } };
    const [r] = await s.sincronizar(7, null, [op]);
    expect(r).toMatchObject({ estado: 'RECHAZADA', mensaje: 'Esta parada ya se atendió' });
    expect(ops.get(UUID(4)).estatus).toBe('RECHAZADA');
    const [again] = await s.sincronizar(7, null, [op]);
    expect(again).toMatchObject({ estado: 'RECHAZADA', duplicada: true });
    expect(rutas.entregar).toHaveBeenCalledTimes(1);
  });

  it('falla del servidor: ERROR y suelta el uuid para reintentar', async () => {
    const { s, ops, pedidos } = armar(['sales.create']);
    pedidos.create.mockRejectedValueOnce(new Error('se cayó la base'));
    const [r] = await s.sincronizar(7, null, [pedido(5)]);
    expect(r.estado).toBe('ERROR');
    expect(ops.has(UUID(5))).toBe(false);
    const [r2] = await s.sincronizar(7, null, [pedido(5)]);
    expect(r2.estado).toBe('APLICADA');
  });

  it('sin el permiso del tipo: RECHAZADA', async () => {
    const { s, rutas } = armar(['sales.create']);
    const [r] = await s.sincronizar(7, null, [{ uuid: UUID(6), tipo: 'NO_ENTREGA', fecha: '2026-12-22T10:00:00Z', datos: { rutaId: 1, paradaId: 2, motivoId: 1 } }]);
    expect(r).toMatchObject({ estado: 'RECHAZADA' });
    expect(r.mensaje).toMatch(/rutas\.deliver/);
    expect(rutas.noEntregado).not.toHaveBeenCalled();
  });

  it('el chofer no atiende la ruta de otro', async () => {
    const { s, rutas } = armar(['rutas.deliver']);
    const [r] = await s.sincronizar(8, null, [{ uuid: UUID(7), tipo: 'NO_ENTREGA', fecha: '2026-12-22T10:00:00Z', datos: { rutaId: 1, paradaId: 2, motivoId: 1 } }]);
    expect(r.mensaje).toMatch(/otro chofer/);
    expect(rutas.noEntregado).not.toHaveBeenCalled();
  });

  it('aplica en el orden en que se hicieron en el teléfono', async () => {
    const { s, pedidos } = armar(['sales.create']);
    pedidos.create.mockImplementation(async (d: any) => ({ id: d.detalles[0].cantidad, folio: 'x' }));
    const tarde = { ...pedido(8, '2026-12-22T12:00:00Z'), datos: { clienteId: 4, items: [{ productoId: 2, cantidad: 2 }] } };
    const temprano = { ...pedido(9, '2026-12-22T09:00:00Z'), datos: { clienteId: 4, items: [{ productoId: 2, cantidad: 1 }] } };
    const res = await s.sincronizar(7, null, [tarde, temprano]);
    expect(res.map((r) => r.uuid)).toEqual([UUID(9), UUID(8)]);
  });

  it('la visita usa el día del teléfono y el vendedor es quien sincroniza', async () => {
    const { s, visitas } = armar(['visitas.create']);
    await s.sincronizar(7, null, [{ uuid: UUID(10), tipo: 'VISITA', fecha: '2026-12-21T20:00:00-07:00', datos: { clienteId: 4, motivoId: 2, vendedorId: 99 } } as any]);
    expect(visitas.sinVenta).not.toHaveBeenCalled(); // vendedorId no se acepta del teléfono
    await s.sincronizar(7, null, [{ uuid: UUID(11), tipo: 'VISITA', fecha: '2026-12-21T20:00:00-07:00', datos: { clienteId: 4, motivoId: 2 } }]);
    expect(visitas.sinVenta.mock.calls[0][0]).toMatchObject({ vendedorId: 7, fecha: '2026-12-21' });
  });

  it('un uuid de otro usuario no se reutiliza', async () => {
    const { s, ops } = armar(['sales.create']);
    ops.set(UUID(12), { uuid: UUID(12), usuarioId: 3, estatus: 'APLICADA', resultado: { estado: 'APLICADA' } });
    const [r] = await s.sincronizar(7, null, [pedido(12)]);
    expect(r).toMatchObject({ estado: 'RECHAZADA' });
  });
});

describe('ayudantes', () => {
  it('validarDatos rechaza campos de más y cantidades en cero', async () => {
    await expect(validarDatos(PedidoMovilDto, { clienteId: 1, items: [{ productoId: 1, cantidad: 0 }] })).rejects.toThrow(BadRequestException);
    await expect(validarDatos(PedidoMovilDto, { clienteId: 1, items: [] })).rejects.toThrow(BadRequestException);
    await expect(validarDatos(PedidoMovilDto, { clienteId: 1, items: [{ productoId: 1, cantidad: 1 }] })).resolves.toBeInstanceOf(PedidoMovilDto);
  });

  it('mensajeDe explica cuando hace falta PIN', () => {
    expect(mensajeDe(new AutorizacionRequeridaException('CREDITO' as any, 'Excede el crédito'))).toMatch(/Excede el crédito.*PIN/);
    expect(mensajeDe(new HttpException({ message: ['a', 'b'] }, HttpStatus.BAD_REQUEST))).toBe('a; b');
  });
});
