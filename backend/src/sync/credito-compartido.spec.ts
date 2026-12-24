import { rangoIds, sucursalDeId } from './modo';
import { TABLAS_SUBIDA } from './tablas';
import { SyncNubeService } from './sync-nube.service';
import { SyncTiendaService } from './sync-tienda.service';
import { despuesDe } from './tablas';
import { cuentaDeOtraTienda } from './credito-compartido';
import { AccountsReceivableService } from '../accounts-receivable/accounts-receivable.service';
import { aplicarDevolucionACredito } from '../devoluciones/credito-devolucion';
import { SalesService } from '../sales/sales.service';

const conEnv = async (vars: Record<string, string | undefined>, fn: () => unknown) => {
  const antes = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  Object.entries(vars).forEach(([k, v]) => (v === undefined ? delete process.env[k] : (process.env[k] = v)));
  try {
    return await fn();
  } finally {
    Object.entries(antes).forEach(([k, v]) => (v === undefined ? delete process.env[k] : (process.env[k] = v)));
  }
};

// Antes cada tienda guardaba sola sus cuentas por cobrar: el principal y las demás tiendas
// no veían esa deuda y el cliente podía pasarse de su límite comprando en otra sucursal.
describe('crédito compartido entre sucursales', () => {
  const { desde } = rangoIds(1);
  const cta = desde + 5;
  const venta = desde + 2;

  it('sucursalDeId dice de qué tienda es un id, o null si es del principal', () => {
    expect(sucursalDeId(desde)).toBe(1);
    expect(sucursalDeId(rangoIds(1).hasta - 1)).toBe(1);
    expect(sucursalDeId(rangoIds(2).desde + 9)).toBe(2);
    expect(sucursalDeId(15)).toBeNull();
    expect(sucursalDeId(rangoIds(150).desde - 1)).toBeNull();
  });

  it('las cuentas por cobrar suben después de las ventas', () => {
    expect(TABLAS_SUBIDA.indexOf('cuentasCobrar' as any)).toBe(TABLAS_SUBIDA.indexOf('ventas') + 1);
  });

  it('la tienda sube sus cuentas por cobrar con sus abonos, sólo las de su rango', async () => {
    await conEnv({ ERP_MODO: 'TIENDA', ERP_SUCURSAL_ID: '1' }, async () => {
      const tienda = new SyncTiendaService({ almacen: { findMany: jest.fn().mockResolvedValue([]) } } as any);
      const t = '2026-12-23T10:00:00.000Z';
      const q: any = await tienda.consultaSubida('cuentasCobrar' as any, { t, id: 3 });
      expect(q.modelo).toBe('cuentaCobrar');
      expect(q.where.AND).toEqual([despuesDe({ t, id: 3 }), { id: { gte: desde, lt: rangoIds(1).hasta } }]);
      expect(q.include).toEqual({ abonos: true });
    });
  });

  describe('el principal recibe las cuentas de la tienda', () => {
    let tx: any;
    let service: SyncNubeService;
    const fila = (x: any = {}) => ({
      id: cta, ventaId: venta, clienteId: 8, montoOriginal: '100', saldoPendiente: '100', estatus: 'PENDIENTE',
      fechaVenta: '2026-12-23', fechaVencimiento: '2027-01-22', diasCredito: 30, abonos: [], ...x,
    });
    beforeEach(() => {
      tx = {
        $queryRawUnsafe: jest.fn().mockResolvedValue([]),
        venta: { findUnique: jest.fn().mockResolvedValue({ sucursalId: 1 }) },
        cuentaCobrar: { upsert: jest.fn() },
        cuentaCobrarAbono: { createMany: jest.fn() },
        cliente: { update: jest.fn() },
      };
      const prisma: any = {
        almacen: { findMany: jest.fn().mockResolvedValue([]) },
        sucursalSync: { update: jest.fn() },
        $transaction: (fn: any) => fn(tx),
      };
      service = new SyncNubeService(prisma);
    });

    it('una cuenta nueva sube el saldo del cliente en el principal', async () => {
      await service.subir(1, 'cuentasCobrar' as any, [fila()]);
      const u = tx.cuentaCobrar.upsert.mock.calls[0][0];
      expect(u.where).toEqual({ id: cta });
      expect(u.create).toMatchObject({ id: cta, ventaId: venta, clienteId: 8, saldoPendiente: '100' });
      expect(u.create.abonos).toBeUndefined();
      expect(tx.cliente.update).toHaveBeenCalledWith({ where: { id: 8 }, data: { saldoActual: { increment: 100 } } });
    });

    it('bloquea la cuenta que ya tenía antes de calcular la diferencia', async () => {
      await service.subir(1, 'cuentasCobrar' as any, [fila()]);
      const [sql, id] = tx.$queryRawUnsafe.mock.calls[0];
      expect(sql).toMatch(/FROM "cuentas_cobrar" WHERE "id" = \$1 FOR UPDATE/);
      expect(id).toBe(cta);
    });

    it('un abono en la tienda baja el saldo sólo por la diferencia, y repetir el envío no lo mueve', async () => {
      tx.$queryRawUnsafe.mockResolvedValue([{ clienteId: 8, saldoPendiente: '100', estatus: 'PENDIENTE' }]);
      const abono = { id: cta + 1, cuentaId: cta, monto: '30.10', fechaAbono: '2026-12-23', metodoPago: 'EFECTIVO', usuarioId: 1 };
      await service.subir(1, 'cuentasCobrar' as any, [fila({ saldoPendiente: '69.90', estatus: 'PAGADA_PARCIAL', abonos: [abono] })]);
      expect(tx.cliente.update).toHaveBeenCalledWith({ where: { id: 8 }, data: { saldoActual: { increment: -30.1 } } });
      expect(tx.cuentaCobrarAbono.createMany).toHaveBeenCalledWith({ data: [abono], skipDuplicates: true });
      tx.cliente.update.mockClear();
      tx.$queryRawUnsafe.mockResolvedValue([{ clienteId: 8, saldoPendiente: '69.90', estatus: 'PAGADA_PARCIAL' }]);
      await service.subir(1, 'cuentasCobrar' as any, [fila({ saldoPendiente: '69.90', estatus: 'PAGADA_PARCIAL' })]);
      expect(tx.cliente.update).not.toHaveBeenCalled();
    });

    it('una cuenta cancelada en la tienda deja de contar', async () => {
      tx.$queryRawUnsafe.mockResolvedValue([{ clienteId: 8, saldoPendiente: '40', estatus: 'PAGADA_PARCIAL' }]);
      await service.subir(1, 'cuentasCobrar' as any, [fila({ saldoPendiente: '40', estatus: 'CANCELADA' })]);
      expect(tx.cliente.update).toHaveBeenCalledWith({ where: { id: 8 }, data: { saldoActual: { increment: -40 } } });
    });

    it('rechaza cuentas fuera del rango, de una venta de otra sucursal o abonos de otra cuenta', async () => {
      await expect(service.subir(1, 'cuentasCobrar' as any, [fila({ id: 77 })])).rejects.toThrow(/rango/);
      tx.venta.findUnique.mockResolvedValueOnce({ sucursalId: 2 });
      await expect(service.subir(1, 'cuentasCobrar' as any, [fila()])).rejects.toThrow(/otra sucursal/);
      tx.venta.findUnique.mockResolvedValueOnce(null);
      await expect(service.subir(1, 'cuentasCobrar' as any, [fila()])).rejects.toThrow(/otra sucursal/);
      await expect(service.subir(1, 'cuentasCobrar' as any, [fila({ abonos: [{ id: cta + 1, cuentaId: cta + 9 }] })])).rejects.toThrow(/otra cuenta/);
      await expect(service.subir(1, 'cuentasCobrar' as any, [fila({ abonos: [{ id: 3, cuentaId: cta }] })])).rejects.toThrow(/rango/);
    });
  });

  it('el principal manda a cada tienda lo que el cliente debe fuera de ella', async () => {
    const prisma: any = {
      tenant: { findMany: jest.fn().mockResolvedValue([]) },
      cliente: { findMany: jest.fn().mockResolvedValue([{ id: 8, saldoActual: '250.50', updatedAt: new Date('2026-12-23T10:00:00Z') }, { id: 9, saldoActual: '40', updatedAt: new Date('2026-12-23T10:00:00Z') }]) },
      cuentaCobrar: { groupBy: jest.fn().mockResolvedValue([{ clienteId: 8, _sum: { saldoPendiente: '100.20' } }]) },
      sucursalSync: { update: jest.fn() },
    };
    for (const m of ['sucursal', 'almacen', 'caja', 'unidadMedida', 'categoria', 'marca', 'proveedor', 'permiso', 'rol', 'rolesPermisos', 'usuario', 'usuariosRoles', 'producto', 'productoComponente', 'listaPrecio', 'listaPrecioItem', 'motivo', 'metodoPago']) {
      prisma[m] = { findMany: jest.fn().mockResolvedValue([]) };
    }
    const r = await new SyncNubeService(prisma).bajar(1, {});
    const clientes = r.tablas.find((t: any) => t.nombre === 'clientes')!;
    expect(clientes.filas.map((f: any) => [f.id, f.saldoFuera])).toEqual([[8, 150.3], [9, 40]]);
    const w = prisma.cuentaCobrar.groupBy.mock.calls[0][0];
    expect(w.where).toEqual({ clienteId: { in: [8, 9] }, id: { gte: desde, lt: rangoIds(1).hasta }, estatus: { not: 'CANCELADA' } });
  });

  describe('la tienda fija el saldo con lo de fuera más lo suyo', () => {
    it('saldo = lo de fuera + lo que deben sus cuentas, sin mover la fecha de cambio', async () => {
      await conEnv({ ERP_MODO: 'TIENDA', ERP_SUCURSAL_ID: '1' }, async () => {
        const tx: any = {
          cliente: { upsert: jest.fn() },
          cuentaCobrar: { groupBy: jest.fn().mockResolvedValue([{ clienteId: 8, _sum: { saldoPendiente: '20.10' } }]) },
          $queryRawUnsafe: jest.fn().mockResolvedValue([]),
          $executeRawUnsafe: jest.fn(),
        };
        const tienda = new SyncTiendaService({ $transaction: (fn: any) => fn(tx) } as any);
        await tienda.aplicarBajada({ tablas: [{ nombre: 'clientes', filas: [{ id: 8, codigo: 'C8', saldoActual: '999', saldoFuera: 150.3 }, { id: 9, codigo: 'C9', saldoFuera: 0 }] }] });
        expect(tx.cliente.upsert.mock.calls[0][0].create.saldoFuera).toBeUndefined();
        const [bloqueo, ids] = tx.$queryRawUnsafe.mock.calls[0];
        expect(bloqueo).toMatch(/FROM "clientes" WHERE "id" = ANY\(\$1::int\[\]\) ORDER BY "id" FOR UPDATE/);
        expect(ids).toEqual([8, 9]);
        expect(tx.$queryRawUnsafe.mock.invocationCallOrder[0]).toBeLessThan(tx.cuentaCobrar.groupBy.mock.invocationCallOrder[0]);
        expect(tx.cuentaCobrar.groupBy.mock.calls[0][0].where).toEqual({ clienteId: { in: [8, 9] }, id: { gte: desde, lt: rangoIds(1).hasta }, estatus: { not: 'CANCELADA' } });
        const sets = tx.$executeRawUnsafe.mock.calls.map((c: any[]) => [String(c[0]), c[1], c[2]]);
        expect(sets).toEqual([
          [expect.stringMatching(/^UPDATE "clientes" SET "saldo_actual" = \$2 WHERE "id" = \$1$/), 8, 170.4],
          [expect.any(String), 9, 0],
        ]);
      });
    });

    it('con un principal viejo (sin saldoFuera) el saldo de la tienda no se toca', async () => {
      await conEnv({ ERP_MODO: 'TIENDA', ERP_SUCURSAL_ID: '1' }, async () => {
        const tx: any = { cliente: { upsert: jest.fn() }, cuentaCobrar: { groupBy: jest.fn() }, $queryRawUnsafe: jest.fn(), $executeRawUnsafe: jest.fn() };
        const tienda = new SyncTiendaService({ $transaction: (fn: any) => fn(tx) } as any);
        await tienda.aplicarBajada({ tablas: [{ nombre: 'clientes', filas: [{ id: 8, codigo: 'C8' }] }] });
        expect(tx.$executeRawUnsafe).not.toHaveBeenCalled();
        expect(tx.cuentaCobrar.groupBy).not.toHaveBeenCalled();
      });
    });
  });

  describe('en el principal no se mueve la cuenta de una tienda', () => {
    it('cuentaDeOtraTienda sólo responde en el principal y para ids de tienda', async () => {
      expect(cuentaDeOtraTienda(cta)).toBe(1);
      expect(cuentaDeOtraTienda(15)).toBeNull();
      await conEnv({ ERP_MODO: 'TIENDA', ERP_SUCURSAL_ID: '1' }, () => expect(cuentaDeOtraTienda(cta)).toBeNull());
    });

    it('un abono en el principal a una cuenta de la tienda se rechaza', async () => {
      const tx: any = {
        $queryRawUnsafe: jest.fn().mockResolvedValue([]),
        cuentaCobrar: { findUnique: jest.fn().mockResolvedValue({ id: cta, clienteId: 8, saldoPendiente: 100, estatus: 'PENDIENTE' }), update: jest.fn() },
        cuentaCobrarAbono: { create: jest.fn() },
        cliente: { update: jest.fn() },
      };
      const ar = new AccountsReceivableService({ $transaction: (fn: any) => fn(tx) } as any, {} as any);
      await expect(ar.registerPayment({ cuentaId: cta, monto: 10, metodoPago: 'EFECTIVO' } as any, 1)).rejects.toThrow(/tienda de la sucursal 1/);
      expect(tx.cuentaCobrarAbono.create).not.toHaveBeenCalled();
    });

    it('cancelar en el principal una venta de la tienda se rechaza', async () => {
      const prisma: any = { venta: { findUnique: jest.fn().mockResolvedValue({ folio: 'S1-VT-1', total: 100, estatus: 'COMPLETADA' }) }, $transaction: jest.fn() };
      const sales = new SalesService(prisma, {} as any, {} as any, {} as any, {} as any);
      await expect(sales.cancel(venta, { motivoCancelacion: 'x' } as any, 1)).rejects.toThrow(/tienda de la sucursal 1/);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('una devolución en el principal de una venta a crédito de la tienda se rechaza', async () => {
      const tx: any = { $queryRawUnsafe: jest.fn(), cuentaCobrar: { findMany: jest.fn(), update: jest.fn() }, cliente: { update: jest.fn() } };
      await expect(aplicarDevolucionACredito(tx, { id: venta, tipoVenta: 'CREDITO', clienteId: 8 }, 500)).rejects.toThrow(/tienda de la sucursal 1/);
      expect(tx.cuentaCobrar.update).not.toHaveBeenCalled();
    });
  });
});
