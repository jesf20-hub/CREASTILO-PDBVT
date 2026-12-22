import { BadRequestException } from '@nestjs/common';
import { VentaEngineService } from './venta-engine.service';
import { AutorizacionRequeridaException } from '../common/services/supervisor.service';

/**
 * Motor de ventas compartido por /sales y /pospdv/sale (Fase 1, ADR-011):
 * PEPS entre varios lotes, margen mínimo, crédito y pagos de contado.
 */
describe('VentaEngineService', () => {
  describe('repartirPeps', () => {
    const lotes = [
      { id: 1, cantidad_actual: 3, costo_unitario: 10 },
      { id: 2, cantidad_actual: 5, costo_unitario: 12 },
    ];

    it('toma primero del lote más viejo y sigue con el siguiente', () => {
      expect(VentaEngineService.repartirPeps(lotes, 6, 11)).toEqual([
        { loteId: 1, cantidad: 3, costo: 10 },
        { loteId: 2, cantidad: 3, costo: 12 },
      ]);
    });

    it('antes rechazaba la venta si el primer lote no alcanzaba; ahora la reparte', () => {
      const porciones = VentaEngineService.repartirPeps(lotes, 8, 11);
      expect(porciones.reduce((s, p) => s + p.cantidad, 0)).toBe(8);
    });

    it('si los lotes no alcanzan, el resto sale sin lote con el costo del inventario', () => {
      expect(VentaEngineService.repartirPeps(lotes, 10, 11).at(-1)).toEqual({ loteId: null, cantidad: 2, costo: 11 });
    });

    it('un lote sin costo usa el costo del inventario', () => {
      expect(VentaEngineService.repartirPeps([{ id: 7, cantidad_actual: 4, costo_unitario: 0 }], 2, 9)).toEqual([
        { loteId: 7, cantidad: 2, costo: 9 },
      ]);
    });
  });

  describe('validarPaquete (Fase 4, ADR-014)', () => {
    const d = (x: string) => new Date(x + 'T00:00:00Z');
    const p = { descripcionCorta: 'Despensa', paqueteDesde: d('2026-12-01'), paqueteHasta: d('2026-12-31'), paqueteMaxPorVenta: 2 };
    it('dentro de la vigencia y del máximo pasa', () => {
      expect(() => VentaEngineService.validarPaquete(p, 3, 2, '2026-12-22')).not.toThrow();
    });
    it('antes de empezar o después de terminar no se vende', () => {
      expect(() => VentaEngineService.validarPaquete(p, 3, 1, '2026-11-30')).toThrow(/empieza a venderse el 01\/12\/2026/);
      expect(() => VentaEngineService.validarPaquete(p, 3, 1, '2027-01-01')).toThrow(/ya no está vigente/);
    });
    it('el último día todavía vale', () => {
      expect(() => VentaEngineService.validarPaquete(p, 3, 1, '2026-12-31')).not.toThrow();
    });
    it('respeta el máximo por venta sumando todos los renglones', () => {
      expect(() => VentaEngineService.validarPaquete(p, 3, 3, '2026-12-22')).toThrow(/como máximo 2/);
    });
    it('sin vigencia ni máximo sólo pide componentes', () => {
      expect(() => VentaEngineService.validarPaquete({ descripcionCorta: 'X' }, 1, 100, '2026-12-22')).not.toThrow();
      expect(() => VentaEngineService.validarPaquete({ descripcionCorta: 'X' }, 0, 1, '2026-12-22')).toThrow(BadRequestException);
    });
  });

  describe('precioMinimo', () => {
    it('con margen 0 el mínimo es el costo (no vender abajo del costo)', () => {
      expect(VentaEngineService.precioMinimo(80, 0)).toBe(80);
    });

    it('con margen 20% sobre un costo de 80 el mínimo es 100', () => {
      expect(VentaEngineService.precioMinimo(80, 20)).toBeCloseTo(100);
    });

    it('sin costo no se puede revisar', () => {
      expect(VentaEngineService.precioMinimo(0, 20)).toBeNull();
    });
  });

  describe('registrar', () => {
    const VENDEDOR = 5;
    let tx: any;
    let supervisor: any;
    let engine: VentaEngineService;

    const producto = { id: 1, descripcionCorta: 'Frijol 1kg', iva: 0, aplicaLote: false, margenMinimo: null };
    const venta = (over: any = {}) => ({
      sucursalId: 1,
      tipoVenta: 'CONTADO',
      items: [{ productoId: 1, cantidad: 2, precioUnitario: 30 }],
      pagos: [{ metodoPago: 'EFECTIVO', monto: 100 }],
      ...over,
    });

    beforeEach(() => {
      tx = {
        configuracionGeneral: { findFirst: jest.fn().mockResolvedValue({ margenMinimo: 0 }) },
        producto: { findUnique: jest.fn().mockResolvedValue(producto) },
        // Inventario: 10 piezas, costo 20.
        $queryRawUnsafe: jest.fn().mockResolvedValue([{ existencia_actual: 10, ultimo_costo: 20, costo_promedio: 20 }]),
        $executeRawUnsafe: jest.fn(),
        venta: { create: jest.fn(async ({ data }) => ({ id: 77, folio: 'VT-1', ...data })) },
        movimientoInventario: { createMany: jest.fn() },
        cliente: { findUnique: jest.fn(), update: jest.fn() },
        cuentaCobrar: { create: jest.fn() },
      };
      // La sucursal 1 tiene su almacén principal 1 (lo de siempre).
      const prisma: any = { $transaction: (fn: any) => fn(tx), almacen: { findMany: jest.fn().mockResolvedValue([{ id: 1, tipo: 'PRINCIPAL' }]) } };
      supervisor = {
        aprobador: jest.fn(async () => {
          throw new AutorizacionRequeridaException('BAJO_MARGEN', 'pide PIN');
        }),
        registrar: jest.fn(),
      };
      engine = new VentaEngineService(prisma, supervisor);
    });

    it('la caja vende del almacén principal de su sucursal, no del que tiene su mismo id', async () => {
      const db: any = { almacen: { findMany: jest.fn() } };
      db.almacen.findMany.mockResolvedValueOnce([{ id: 3, tipo: 'BODEGA' }, { id: 7, tipo: 'PRINCIPAL' }]);
      await expect(engine.almacenDeLaCaja(db, 2)).resolves.toBe(7);
      db.almacen.findMany.mockResolvedValueOnce([{ id: 3, tipo: 'BODEGA' }]);
      await expect(engine.almacenDeLaCaja(db, 2)).resolves.toBe(3);
      db.almacen.findMany.mockResolvedValueOnce([]);
      await expect(engine.almacenDeLaCaja(db, 2)).resolves.toBe(2);
      expect(db.almacen.findMany.mock.calls[0][0].where).toEqual({ sucursalId: 2, activo: true, tipo: { not: 'VEHICULO' } });
    });

    it('venta normal: cobra, da cambio y guarda movimientos con el id de la venta', async () => {
      const v = await engine.registrar(venta() as any, VENDEDOR, 'VT-1');
      expect(v.total).toBe(60);
      expect(v.cambio).toBe(40);
      expect(supervisor.aprobador).not.toHaveBeenCalled();
      expect(tx.movimientoInventario.createMany.mock.calls[0][0].data[0]).toMatchObject({ referenciaId: 77, cantidad: 2 });
    });

    it('contado con pago incompleto no pasa', async () => {
      await expect(engine.registrar(venta({ pagos: [{ metodoPago: 'EFECTIVO', monto: 50 }] }) as any, VENDEDOR, 'VT-1'))
        .rejects.toThrow('Falta pagar $10.00');
    });

    it('a crédito necesita cliente', async () => {
      await expect(engine.registrar(venta({ tipoVenta: 'CREDITO', pagos: [] }) as any, VENDEDOR, 'VT-1'))
        .rejects.toBeInstanceOf(BadRequestException);
    });

    it('abajo del costo pide PIN y no guarda la venta', async () => {
      const dto = venta({ items: [{ productoId: 1, cantidad: 2, precioUnitario: 15 }] });
      await expect(engine.registrar(dto as any, VENDEDOR, 'VT-1')).rejects.toBeInstanceOf(AutorizacionRequeridaException);
      expect(supervisor.aprobador.mock.calls[0][2]).toBe('BAJO_MARGEN');
      expect(tx.venta.create).not.toHaveBeenCalled();
    });

    it('el descuento cuenta para el margen', async () => {
      const dto = venta({ items: [{ productoId: 1, cantidad: 2, precioUnitario: 25, descuento: 20 }] });
      await expect(engine.registrar(dto as any, VENDEDOR, 'VT-1')).rejects.toBeInstanceOf(AutorizacionRequeridaException);
    });

    it('el margen del producto manda sobre el general', async () => {
      tx.producto.findUnique.mockResolvedValue({ ...producto, margenMinimo: 50 });
      // Costo 20 y margen 50% => mínimo 40; vender a 30 pide PIN.
      await expect(engine.registrar(venta() as any, VENDEDOR, 'VT-1')).rejects.toBeInstanceOf(AutorizacionRequeridaException);
    });

    it('con PIN válido vende abajo del margen y deja la autorización registrada', async () => {
      supervisor.aprobador.mockResolvedValue(9);
      const dto = venta({ items: [{ productoId: 1, cantidad: 2, precioUnitario: 15 }], pinSupervisor: '4321' });
      await engine.registrar(dto as any, VENDEDOR, 'VT-1');
      expect(supervisor.registrar.mock.calls[0][0]).toMatchObject({ accion: 'BAJO_MARGEN', autorizadoPorId: 9, referenciaId: 77 });
    });

    describe('crédito', () => {
      const credito = (over: any = {}) => venta({ tipoVenta: 'CREDITO', clienteId: 3, pagos: [], ...over });

      it('dentro del límite: crea la cuenta por cobrar con los días de crédito del cliente', async () => {
        tx.cliente.findUnique.mockResolvedValue({ id: 3, estatus: 'ACTIVO', saldoActual: 0, limiteCredito: 1000, diasCredito: 15 });
        await engine.registrar(credito() as any, VENDEDOR, 'VT-1');
        expect(tx.cuentaCobrar.create.mock.calls[0][0].data).toMatchObject({ montoOriginal: 60, diasCredito: 15 });
        expect(supervisor.aprobador).not.toHaveBeenCalled();
      });

      it('si se pasa del límite pide PIN (antes el POS no lo revisaba)', async () => {
        tx.cliente.findUnique.mockResolvedValue({ id: 3, estatus: 'ACTIVO', saldoActual: 980, limiteCredito: 1000, diasCredito: 15 });
        await expect(engine.registrar(credito() as any, VENDEDOR, 'VT-1')).rejects.toBeInstanceOf(AutorizacionRequeridaException);
        expect(supervisor.aprobador.mock.calls[0][2]).toBe('CREDITO_EXCEDIDO');
        expect(tx.cuentaCobrar.create).not.toHaveBeenCalled();
      });

      it('el anticipo baja lo que queda por cobrar', async () => {
        tx.cliente.findUnique.mockResolvedValue({ id: 3, estatus: 'ACTIVO', saldoActual: 0, limiteCredito: 1000, diasCredito: 15 });
        await engine.registrar(credito({ pagos: [{ metodoPago: 'EFECTIVO', monto: 20 }] }) as any, VENDEDOR, 'VT-1');
        expect(tx.cuentaCobrar.create.mock.calls[0][0].data.montoOriginal).toBe(40);
      });

      it('no vende a crédito a un cliente inactivo', async () => {
        tx.cliente.findUnique.mockResolvedValue({ id: 3, estatus: 'INACTIVO', saldoActual: 0, limiteCredito: 1000, diasCredito: 15 });
        await expect(engine.registrar(credito() as any, VENDEDOR, 'VT-1')).rejects.toThrow('no está activo');
      });
    });

    it('con lotes reparte PEPS y descuenta cada lote', async () => {
      tx.producto.findUnique.mockResolvedValue({ ...producto, aplicaLote: true });
      tx.$queryRawUnsafe
        .mockResolvedValueOnce([{ existencia_actual: 10, ultimo_costo: 20 }])
        .mockResolvedValueOnce([
          { id: 1, cantidad_actual: 1, costo_unitario: 18 },
          { id: 2, cantidad_actual: 5, costo_unitario: 22 },
        ]);
      const v: any = await engine.registrar(venta() as any, VENDEDOR, 'VT-1');
      const detalles = tx.venta.create.mock.calls[0][0].data.detalles.create;
      expect(detalles.map((d: any) => [d.loteId, d.cantidad])).toEqual([[1, 1], [2, 1]]);
      expect(v.total).toBe(60);
      const updatesLote = tx.$executeRawUnsafe.mock.calls.filter((c: any[]) => String(c[0]).includes('producto_lotes'));
      expect(updatesLote.map((c: any[]) => [c[1], c[2]])).toEqual([[1, 1], [1, 2]]);
    });
  });
});
