import { Prisma } from '@prisma/client';
import { enRango, prefijoFolio, rangoIds, validarModo } from './modo';
import { motivoBloqueo } from './bloqueo-tienda';
import { TABLAS_BAJADA, conTraslape, datosBajada, despuesDe, soloColumnas } from './tablas';
import { SyncNubeService, estadoTienda, hashToken } from './sync-nube.service';
import { SyncTiendaService } from './sync-tienda.service';
import { siguienteFolio } from '../common/services/inventario-lotes.service';
import { conEnv } from '../../test/entorno';

describe('Sincronización de tiendas (ADR-014)', () => {
  describe('modo y rangos de ids', () => {
    it('cada sucursal tiene su rango, sin traslapes y dentro de un int de Postgres', () => {
      const r1 = rangoIds(1);
      const r2 = rangoIds(2);
      expect(r1).toEqual({ desde: 1_990_000_000, hasta: 2_000_000_000 });
      expect(r2.hasta).toBe(r1.desde);
      expect(r1.hasta).toBeLessThan(2_147_483_647);
      expect(enRango(1_990_000_005, 1)).toBe(true);
      expect(enRango(1_990_000_005, 2)).toBe(false);
      expect(enRango(15, 1)).toBe(false);
      expect(() => rangoIds(0)).toThrow();
      expect(rangoIds(150).desde).toBeGreaterThan(400_000_000);
    });

    it('prefijo de folio sólo en modo TIENDA', async () => {
      await conEnv({ ERP_MODO: undefined, ERP_SUCURSAL_ID: '3' }, () => expect(prefijoFolio()).toBe(''));
      await conEnv({ ERP_MODO: 'tienda', ERP_SUCURSAL_ID: '3' }, () => expect(prefijoFolio()).toBe('S3-'));
    });

    it('siguienteFolio respeta el prefijo de la tienda', async () => {
      const delegate = { findFirst: jest.fn().mockResolvedValue({ folio: 'S3-VT-209901-000041' }) };
      await conEnv({ ERP_MODO: 'TIENDA', ERP_SUCURSAL_ID: '3' }, async () => {
        const folio = await siguienteFolio(delegate, 'VT');
        expect(folio).toMatch(/^S3-VT-\d{6}-000042$/);
        expect(delegate.findFirst.mock.calls[0][0].where.folio.startsWith).toMatch(/^S3-VT-\d{6}-$/);
      });
    });

    it('en modo TIENDA faltar la configuración impide arrancar', async () => {
      await conEnv({ ERP_MODO: 'TIENDA', ERP_SUCURSAL_ID: '2', ERP_NUBE_URL: '', ERP_SYNC_TOKEN: 'x' }, () =>
        expect(() => validarModo()).toThrow(/ERP_NUBE_URL/));
      await conEnv({ ERP_MODO: undefined }, () => expect(() => validarModo()).not.toThrow());
    });
  });

  describe('bloqueo de catálogos en la tienda', () => {
    it.each([
      ['POST', '/api/v1/products', true],
      ['PUT', '/api/v1/products/5/paquete', true],
      ['DELETE', '/api/v1/precios/listas/2', true],
      ['POST', '/api/v1/precios/resolver', false],
      ['PUT', '/api/v1/clients/9', true],
      ['POST', '/api/v1/clients/import-csv', true],
      ['POST', '/api/v1/clients', false],
      ['POST', '/api/v1/auth/change-password', true],
      ['PUT', '/api/v1/autorizaciones/mi-pin', true],
      ['POST', '/api/v1/auth/login', false],
      ['POST', '/api/v1/pospdv/venta', false],
      ['GET', '/api/v1/products', false],
      ['POST', '/api/v1/users?x=1', true],
      // Resurtido: sólo la captura de mínimos y proveedores de un producto (ADR-018)
      ['PUT', '/api/v1/products/5/resurtido/2', false],
      ['PUT', '/api/v1/products/5/resurtido/2/?x=1', false],
      ['PUT', '/api/v1/products/5/proveedores/7', false],
      ['DELETE', '/api/v1/products/5/proveedores/7', false],
      ['DELETE', '/api/v1/products/5/resurtido/2', true],
      ['POST', '/api/v1/products/5/resurtido/2', true],
      ['POST', '/api/v1/products/5/proveedores/7', true],
      ['PATCH', '/api/v1/products/5/proveedores/7', true],
      ['PUT', '/api/v1/products/5', true],
      ['PUT', '/api/v1/products/5/resurtido', true],
      ['PUT', '/api/v1/products/5/proveedores', true],
      ['PUT', '/api/v1/products/5/resurtido/2/otra', true],
      ['PUT', '/api/v1/products/x/resurtido/2', true],
      ['PUT', '/api/v1/products/5/resurtido/2x', true],
      ['PUT', '/api/v1/products/5/resurtidos/2', true],
      ['PUT', '/api/v1/products/5/resurtido/2%2F..%2Fpaquete', true],
      ['PUT', '/api/v1/products/5/paquete?a=/products/5/resurtido/2', true],
      ['PUT', '/api/v1/warehouses/5/resurtido/2', true],
      ['PUT', '/api/v1/providers/5/proveedores/7', true],
      // Express no distingue mayúsculas: /API/V1/Products llega al mismo controlador
      ['POST', '/API/V1/products', true],
      ['POST', '/api/v1/Products', true],
      ['put', '/Api/V1/USERS/3', true],
      ['PUT', '/api/v1/Clients/9', true],
      ['POST', '/api/v1/Auth/Change-Password', true],
      ['POST', '/api/v1/CLIENTS', false],
      ['POST', '/API/v1/precios/RESOLVER', false],
      ['PUT', '/api/v1/Products/5/Resurtido/2', false],
    ])('%s %s → bloqueado: %s', (m, r, bloqueado) => {
      expect(!!motivoBloqueo(m as string, r as string)).toBe(bloqueado);
    });
  });

  describe('filas que cruzan entre servidores', () => {
    it('soloColumnas quita relaciones y rechaza escrituras anidadas', () => {
      const f = soloColumnas('venta', { id: 1, folio: 'X', sucursal: { connect: { id: 1 } }, cosa: 1 });
      expect(f).toEqual({ id: 1, folio: 'X' });
      expect(() => soloColumnas('cliente', { id: 1, vendedorId: { set: 5 } })).toThrow(/inválido/);
      expect(() => soloColumnas('cliente', { codigo: 'A' })).toThrow(/sin id/);
      expect(soloColumnas('tenant', { id: 1, config: { a: 1 } }).config).toEqual({ a: 1 });
    });

    it('datosBajada: el saldo del cliente y lo de la sesión del usuario no se pisan', () => {
      const clientes = TABLAS_BAJADA.find((t) => t.nombre === 'clientes')!;
      const { create, update } = datosBajada(clientes, { id: 4, codigo: 'C', saldoActual: '50', saldoVencido: '0' });
      expect(create.saldoActual).toBe('50');
      expect(update).toEqual({ codigo: 'C' });
      const usuarios = TABLAS_BAJADA.find((t) => t.nombre === 'usuarios')!;
      const u = datosBajada(usuarios, { id: 1, username: 'a', intentosFallidos: 3, resetToken: 'z' });
      expect(u.create.resetToken).toBeUndefined();
      expect(u.update.intentosFallidos).toBeUndefined();
      const almacenes = TABLAS_BAJADA.find((t) => t.nombre === 'almacenes')!;
      const a = datosBajada(almacenes, { id: 2, responsableId: 7 });
      expect(a.create.responsableId).toBeNull();
      expect(a.update.responsableId).toBeUndefined();
      const tenants = TABLAS_BAJADA.find((t) => t.nombre === 'tenants')!;
      expect(datosBajada(tenants, { id: 1, config: null }).create.config).toBe(Prisma.DbNull);
    });

    it('los mínimos y proveedores capturados en la tienda no los pisa la bajada (ADR-018)', () => {
      const modelos = TABLAS_BAJADA.map((t) => t.modelo);
      expect(modelos).not.toContain('inventario');
      expect(modelos).not.toContain('productoProveedor');
    });

    it('cursores: después de (fecha, id) y traslape al empezar el ciclo', () => {
      expect(despuesDe(null)).toEqual({});
      expect(despuesDe({ t: null, id: 50 })).toEqual({ id: { gt: 50 } });
      const w: any = despuesDe({ t: '2026-12-22T10:00:00.000Z', id: 9 });
      expect(w.OR[1]).toEqual({ updatedAt: new Date('2026-12-22T10:00:00.000Z'), id: { gt: 9 } });
      expect(conTraslape({ t: '2026-12-22T10:00:00.000Z', id: 9 })).toEqual({ t: '2026-12-22T09:58:00.000Z', id: 0 });
      expect(conTraslape({ t: null, id: 150 })).toEqual({ t: null, id: 0 });
      expect(conTraslape(null)).toBeNull();
    });
  });

  describe('estado de cada tienda en el principal', () => {
    const ahora = new Date('2026-12-22T12:00:00Z');
    const hace = (min: number) => new Date(ahora.getTime() - min * 60000);
    it('al día, con retraso, sin conexión, con error, desactivada', () => {
      expect(estadoTienda(null, ahora)).toBe('SIN_CONFIGURAR');
      expect(estadoTienda({ activo: true, ultimoContacto: hace(1), ultimoError: null }, ahora)).toBe('AL_DIA');
      expect(estadoTienda({ activo: true, ultimoContacto: hace(20), ultimoError: null }, ahora)).toBe('CON_RETRASO');
      expect(estadoTienda({ activo: true, ultimoContacto: hace(90), ultimoError: null }, ahora)).toBe('SIN_CONEXION');
      expect(estadoTienda({ activo: true, ultimoContacto: hace(1), ultimoError: 'x' }, ahora)).toBe('CON_ERROR');
      expect(estadoTienda({ activo: false, ultimoContacto: hace(1), ultimoError: null }, ahora)).toBe('DESACTIVADA');
    });
  });

  it('la tienda sube el inventario que cambió, con sus mínimos (ADR-018)', async () => {
    await conEnv({ ERP_MODO: 'TIENDA', ERP_SUCURSAL_ID: '1' }, async () => {
      const fila = { id: 1, productoId: 3, almacenId: 10, puntoReorden: '6', existenciaMaxima: '20', updatedAt: new Date() };
      const inventario = { findMany: jest.fn().mockResolvedValue([fila]) };
      const tienda = new SyncTiendaService({ almacen: { findMany: jest.fn().mockResolvedValue([{ id: 10 }]) }, inventario } as any);
      const t = '2026-12-22T10:00:00.000Z';
      expect(await tienda.filasSubida('inventario', { t, id: 7 })).toEqual([fila]);
      expect(inventario.findMany.mock.calls[0][0].where.AND).toEqual([despuesDe({ t, id: 7 }), { almacenId: { in: [10] } }]);
    });
  });

  it('la tienda sube sus mermas por fecha de cambio, sólo las de su rango y almacenes (ADR-016)', async () => {
    await conEnv({ ERP_MODO: 'TIENDA', ERP_SUCURSAL_ID: '1' }, async () => {
      const tienda = new SyncTiendaService({ almacen: { findMany: jest.fn().mockResolvedValue([{ id: 10 }]) } } as any);
      const { desde, hasta } = rangoIds(1);
      const t = '2026-12-22T10:00:00.000Z';
      const q: any = await tienda.consultaSubida('mermas' as any, { t, id: 7 });
      expect(q?.modelo).toBe('merma');
      expect(q.where.AND).toEqual([despuesDe({ t, id: 7 }), { id: { gte: desde, lt: hasta } }, { almacenId: { in: [10] } }]);
      expect(q.orderBy).toEqual([{ updatedAt: 'asc' }, { id: 'asc' }]);
    });
  });

  describe('SyncNubeService', () => {
    const prisma: any = {
      sucursalSync: { findUnique: jest.fn(), update: jest.fn(), upsert: jest.fn() },
      sucursal: { findUnique: jest.fn() },
      almacen: { findMany: jest.fn().mockResolvedValue([{ id: 10 }]) },
      $transaction: jest.fn(async (fn: any) => fn(tx)),
    };
    const tx: any = {
      venta: { upsert: jest.fn() }, ventaDetalle: { createMany: jest.fn() }, ventaDetalleComponente: { createMany: jest.fn() },
      ventaPago: { createMany: jest.fn() }, productoLote: { upsert: jest.fn() }, cliente: { upsert: jest.fn() },
      movimientoInventario: { createMany: jest.fn() }, inventario: { upsert: jest.fn() }, corteCaja: { upsert: jest.fn() },
      merma: { upsert: jest.fn() },
    };
    const service = new SyncNubeService(prisma);
    const id = 1_990_000_001;
    beforeEach(() => jest.clearAllMocks());

    it('autentica con el hash del token y rechaza uno equivocado o desactivado', async () => {
      prisma.sucursalSync.findUnique.mockResolvedValue({ sucursalId: 1, tokenHash: hashToken('bueno'), activo: true });
      await expect(service.autenticar('1', 'bueno')).resolves.toBe(1);
      await expect(service.autenticar('1', 'malo')).rejects.toThrow(/inválido/);
      await expect(service.autenticar('x', 'bueno')).rejects.toThrow(/Falta/);
      prisma.sucursalSync.findUnique.mockResolvedValue(null);
      await expect(service.autenticar('1', 'bueno')).rejects.toThrow(/inválido/);
      prisma.sucursalSync.findUnique.mockResolvedValue({ sucursalId: 1, tokenHash: hashToken('bueno'), activo: false });
      await expect(service.autenticar('1', 'bueno')).rejects.toThrow(/desactivada/);
    });

    it('el token se guarda sólo como hash', async () => {
      prisma.sucursal.findUnique.mockResolvedValue({ id: 1 });
      const { token } = await service.generarToken(1);
      const guardado = prisma.sucursalSync.upsert.mock.calls[0][0].create.tokenHash;
      expect(guardado).toBe(hashToken(token));
      expect(guardado).not.toContain(token);
    });

    it('guarda una venta de la tienda con renglones y pagos, sin la cotización', async () => {
      await service.subir(1, 'ventas', [{
        id, folio: 'S1-VT-1', sucursalId: 1, cotizacionId: 5, usuarioId: 1,
        detalles: [{ id: id + 1, ventaId: id, productoId: 3, componentes: [{ id: id + 2, ventaDetalleId: id + 1, productoId: 4 }] }],
        pagos: [{ id: id + 3, ventaId: id, monto: '10' }],
      }]);
      const v = tx.venta.upsert.mock.calls[0][0];
      expect(v.create.cotizacionId).toBeNull();
      expect(v.update.folio).toBeUndefined();
      expect(tx.ventaDetalle.createMany.mock.calls[0][0]).toEqual({ data: [{ id: id + 1, ventaId: id, productoId: 3 }], skipDuplicates: true });
      expect(tx.ventaDetalleComponente.createMany).toHaveBeenCalled();
      expect(tx.ventaPago.createMany).toHaveBeenCalled();
      expect(prisma.sucursalSync.update.mock.calls[0][0].data.ultimoError).toBeNull();
    });

    it('rechaza filas fuera del rango, de otra sucursal o de otro almacén', async () => {
      await expect(service.subir(1, 'ventas', [{ id: 77, sucursalId: 1 }])).rejects.toThrow(/rango/);
      await expect(service.subir(1, 'ventas', [{ id, sucursalId: 2 }])).rejects.toThrow(/otra sucursal/);
      await expect(service.subir(1, 'lotes', [{ id: 5, almacenId: 99 }])).rejects.toThrow(/almacén 99/);
      await expect(service.subir(1, 'movimientos', [{ id, almacenId: 99 }])).rejects.toThrow(/almacén 99/);
      await expect(service.subir(1, 'clientes', [{ id: 3 }])).rejects.toThrow(/rango/);
      await expect(service.subir(1, 'ventas', [{ id, sucursalId: 1, detalles: [{ id: id + 1, ventaId: id + 50 }] }])).rejects.toThrow(/otra venta/);
      // El error queda anotado para la pantalla del principal.
      expect(prisma.sucursalSync.update.mock.calls.at(-1)[0].data.ultimoError).toMatch(/otra venta/);
    });

    it('guarda la merma de la tienda y una cancelación posterior pisa el estatus (ADR-016)', async () => {
      const merma = { id, folio: 'S1-MR-1', productoId: 3, almacenId: 10, cantidad: '2', costoTotal: '16', motivoId: 1, usuarioId: 1, estatus: 'ACTIVA' };
      await service.subir(1, 'mermas' as any, [merma]);
      await service.subir(1, 'mermas' as any, [{ ...merma, estatus: 'CANCELADA', motivoCancelacion: 'error' }]);
      const [alta, cambio] = tx.merma.upsert.mock.calls.map((c: any) => c[0]);
      expect(alta.where).toEqual({ id });
      expect(alta.create).toEqual(merma);
      expect(cambio.update).toMatchObject({ estatus: 'CANCELADA', motivoCancelacion: 'error' });
      expect(cambio.update).not.toHaveProperty('id');
      expect(cambio.update).not.toHaveProperty('folio');
    });

    it('rechaza una merma fuera del rango o de otro almacén (ADR-016)', async () => {
      await expect(service.subir(1, 'mermas' as any, [{ id: 5, almacenId: 10 }])).rejects.toThrow(/rango/);
      await expect(service.subir(1, 'mermas' as any, [{ id, almacenId: 99 }])).rejects.toThrow(/almacén 99/);
      expect(tx.merma.upsert).not.toHaveBeenCalled();
    });

    it('el cliente que sube toma la fecha del principal y no trae saldo', async () => {
      await service.subir(1, 'clientes', [{ id, codigo: 'C1', saldoActual: '900', updatedAt: '2020-01-01T00:00:00Z' }]);
      const c = tx.cliente.upsert.mock.calls[0][0];
      expect(c.create).toEqual({ id, codigo: 'C1' });
    });

    it('existencias por (producto, almacén), sin el id de la tienda', async () => {
      await service.subir(1, 'inventario', [{ id: 4, productoId: 3, almacenId: 10, existenciaActual: '5', puntoReorden: '6', existenciaMaxima: '20' }]);
      const i = tx.inventario.upsert.mock.calls[0][0];
      expect(i.update).toEqual({ existenciaActual: '5', puntoReorden: '6', existenciaMaxima: '20' });
      expect(i.where).toEqual({ productoId_almacenId: { productoId: 3, almacenId: 10 } });
      expect(i.create.id).toBeUndefined();
    });
  });
});
