import { PospdvService } from './pospdv.service';
import { AutorizacionRequeridaException } from '../common/services/supervisor.service';

/**
 * Caja (Fase 1, ADR-011): retiros con PIN, efectivo esperado que resta retiros y
 * cambio, aviso de límite de efectivo y devolución acotada al almacén de la venta.
 */
describe('PospdvService — caja', () => {
  const CAJERO = 4;
  let prisma: any;
  let tx: any;
  let supervisor: any;
  let service: PospdvService;

  const corte = { id: 1, sucursalId: 2, estatus: 'ABIERTO', fechaApertura: new Date('2026-12-21T08:00:00Z'), montoInicial: 500 };

  beforeEach(() => {
    tx = {
      corteMovimiento: { create: jest.fn(async ({ data }) => ({ id: 31, ...data })) },
    };
    prisma = {
      corteCaja: { findUnique: jest.fn().mockResolvedValue(corte), findFirst: jest.fn().mockResolvedValue(corte), update: jest.fn(async ({ data }) => data) },
      // Una venta: pagó $500 en efectivo por $320, se le dieron $180 de cambio; más $200 con tarjeta.
      venta: {
        findMany: jest.fn().mockResolvedValue([
          { pagos: [{ metodoPago: 'EFECTIVO', monto: 500, cambio: 180 }] },
          { pagos: [{ metodoPago: 'TARJETA', monto: 200, cambio: 0 }] },
        ]),
      },
      corteMovimiento: {
        findMany: jest.fn().mockResolvedValue([
          { tipo: 'RETIRO', monto: 100 },
          { tipo: 'ENTRADA', monto: 50 },
        ]),
      },
      motivo: { findFirst: jest.fn() },
      configuracionGeneral: { findFirst: jest.fn().mockResolvedValue({ limiteEfectivoCaja: 600 }) },
      $transaction: (fn: any) => fn(tx),
    };
    supervisor = { aprobador: jest.fn().mockResolvedValue(9), registrar: jest.fn() };
    const tenantScope: any = { getSucursalIdsForTenant: jest.fn().mockResolvedValue(null) };
    service = new PospdvService(prisma, tenantScope, {} as any, supervisor, {} as any);
  });

  it('el cierre resta retiros, suma entradas y no cuenta el cambio como efectivo', async () => {
    const r = await service.cerrarCorte(1, { montoReal: 770 }, CAJERO);
    // 500 inicial + (500 − 180) efectivo + 50 entrada − 100 retiro = 770
    expect(r.montoEsperado).toBe(770);
    expect(r.diferencia).toBe(0);
    expect(r.montoVentasEfectivo).toBe(320);
  });

  it('el Reporte X da el mismo efectivo esperado que el cierre', async () => {
    const r = await service.reporteX(2, null);
    expect(r.efectivoEsperado).toBe(770);
  });

  it('avisa cuando el efectivo en caja pasa del límite', async () => {
    await expect(service.estadoEfectivo(2, null)).resolves.toMatchObject({ corteId: 1, efectivoEnCaja: 770, limite: 600, excede: true });
  });

  describe('retiro', () => {
    it('no deja sacar más de lo que hay en caja', async () => {
      await expect(service.retiro({ corteId: 1, monto: 800 }, CAJERO)).rejects.toThrow('Solo hay $770.00 en caja');
      expect(tx.corteMovimiento.create).not.toHaveBeenCalled();
    });

    it('sin PIN pide autorización y no registra nada', async () => {
      supervisor.aprobador.mockRejectedValue(new AutorizacionRequeridaException('RETIRO_CAJA', 'pide PIN'));
      await expect(service.retiro({ corteId: 1, monto: 300 }, CAJERO)).rejects.toBeInstanceOf(AutorizacionRequeridaException);
      expect(tx.corteMovimiento.create).not.toHaveBeenCalled();
    });

    it('con autorización registra el retiro y quién lo autorizó, con el motivo del catálogo', async () => {
      prisma.motivo.findFirst.mockResolvedValue({ id: 3, descripcion: 'Depósito al banco' });
      await service.retiro({ corteId: 1, monto: 300, motivoId: 3, motivo: 'BBVA', pinSupervisor: '4321' }, CAJERO);
      expect(tx.corteMovimiento.create.mock.calls[0][0].data).toMatchObject({ tipo: 'RETIRO', monto: 300, motivoId: 3, motivo: 'Depósito al banco: BBVA' });
      expect(supervisor.registrar.mock.calls[0][0]).toMatchObject({ accion: 'RETIRO_CAJA', autorizadoPorId: 9, referenciaId: 31 });
    });

    it('rechaza un motivo que no es de retiro', async () => {
      prisma.motivo.findFirst.mockResolvedValue(null);
      await expect(service.retiro({ corteId: 1, monto: 10, motivoId: 99 }, CAJERO)).rejects.toThrow('Motivo no válido');
    });
  });

  describe('devolución', () => {
    let devTx: any;

    beforeEach(() => {
      devTx = {
        venta: {
          findUnique: jest.fn().mockResolvedValue({
            id: 50, folio: 'VT-50', sucursalId: 2, estatus: 'COMPLETADA',
            // Con PEPS el producto 1 viene en dos líneas (dos lotes).
            detalles: [
              { id: 501, productoId: 1, loteId: 11, cantidad: 2, precioUnitario: 10, descuento: 0, iva: 0, costoUnitario: 6 },
              { id: 502, productoId: 1, loteId: 12, cantidad: 3, precioUnitario: 10, descuento: 0, iva: 0, costoUnitario: 7 },
            ],
          }),
          update: jest.fn(),
        },
        devolucionDetalle: { findMany: jest.fn().mockResolvedValue([]) },
        ventaDetalleComponente: { findMany: jest.fn().mockResolvedValue([]) },
        inventario: { upsert: jest.fn() },
        $queryRawUnsafe: jest.fn().mockResolvedValue([{ existencia_actual: 4 }]),
        $executeRawUnsafe: jest.fn(),
        movimientoInventario: { create: jest.fn() },
        devolucion: { create: jest.fn(async ({ data }) => ({ id: 70, ...data })), update: jest.fn(async ({ data }) => data), findFirst: jest.fn() },
        cuentaCobrar: { findMany: jest.fn().mockResolvedValue([]), update: jest.fn() },
        cliente: { update: jest.fn() },
      };
      prisma.$transaction = (fn: any) => fn(devTx);
      prisma.devolucion = { findFirst: jest.fn().mockResolvedValue(null) };
    });

    it('regresa la mercancía solo al almacén de la venta (antes sumaba en todos)', async () => {
      await service.devolucionPos({ ventaId: 50, items: [{ productoId: 1, cantidad: 1 }], motivo: 'Dañado' }, CAJERO);
      const inv = devTx.$executeRawUnsafe.mock.calls.find((c: any[]) => String(c[0]).includes('"inventario"'));
      expect(String(inv[0])).toContain('"almacen_id" = $3');
      expect(inv.slice(1)).toEqual([1, 1, 2]);
    });

    it('una devolución parcial no cancela la venta', async () => {
      await service.devolucionPos({ ventaId: 50, items: [{ productoId: 1, cantidad: 3 }], motivo: 'Dañado' }, CAJERO);
      expect(devTx.venta.update).not.toHaveBeenCalled();
    });

    it('devolver todo sí cancela la venta', async () => {
      await service.devolucionPos({ ventaId: 50, items: [{ productoId: 1, cantidad: 5 }], motivo: 'Dañado' }, CAJERO);
      expect(devTx.venta.update.mock.calls[0][0].data.estatus).toBe('CANCELADA');
    });

    it('no deja devolver más de lo vendido menos lo ya devuelto', async () => {
      devTx.devolucionDetalle.findMany.mockResolvedValue([{ ventaDetalleId: 501, cantidad: 2 }]);
      await expect(service.devolucionPos({ ventaId: 50, items: [{ productoId: 1, cantidad: 4 }], motivo: 'x' }, CAJERO))
        .rejects.toThrow('Solo se pueden devolver 3');
    });

    it('la devolución en la caja de una venta a crédito baja la cuenta por cobrar (ADR-016)', async () => {
      const venta = await devTx.venta.findUnique();
      devTx.venta.findUnique.mockResolvedValue({ ...venta, tipoVenta: 'CREDITO', clienteId: 8 });
      devTx.cuentaCobrar.findMany.mockResolvedValue([{ id: 90, saldoPendiente: 20 }]);
      const r: any = await service.devolucionPos({ ventaId: 50, items: [{ productoId: 1, cantidad: 3 }], motivo: 'Dañado' }, CAJERO);
      expect(devTx.cuentaCobrar.update).toHaveBeenCalledWith({ where: { id: 90 }, data: { saldoPendiente: 0, estatus: 'PAGADA_TOTAL' } });
      // $30 devueltos: $20 bajan la deuda y $10 se le regresan.
      expect(r).toMatchObject({ aplicadoCredito: 20, reembolso: 10 });
    });

    it('pide motivo', async () => {
      await expect(service.devolucionPos({ ventaId: 50, items: [{ productoId: 1, cantidad: 1 }] }, CAJERO))
        .rejects.toThrow('motivo');
    });
  });
});
