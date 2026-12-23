import { BadRequestException } from '@nestjs/common';
import { InventarioLotesService, Porcion, caducidadAlUnir } from './inventario-lotes.service';

// Fase 2 (ADR-012): los traspasos, la carga de la camioneta y las mermas mueven
// la mercancía por lote, sin perder costo ni caducidad.
function txFalso(opts: { aplicaLote: boolean; existencia: number; lotes?: any[] }) {
  const queries: any[][] = [];
  const tx: any = {
    producto: { findUnique: jest.fn().mockResolvedValue({ id: 1, descripcionCorta: 'Frijol', aplicaLote: opts.aplicaLote }) },
    $queryRawUnsafe: jest.fn().mockImplementation((sql: string) => {
      queries.push([sql]);
      if (sql.includes('"inventario"')) {
        return Promise.resolve(opts.existencia >= 0 ? [{ existencia_actual: opts.existencia, ultimo_costo: 10, costo_promedio: 9 }] : []);
      }
      return Promise.resolve(opts.lotes ?? []);
    }),
    $executeRawUnsafe: jest.fn().mockResolvedValue(1),
    movimientoInventario: { create: jest.fn().mockResolvedValue({}) },
    inventario: { upsert: jest.fn().mockResolvedValue({}) },
    productoLote: { findUnique: jest.fn().mockResolvedValue(null), upsert: jest.fn().mockImplementation(({ where }: any) => Promise.resolve({ id: where.productoId_almacenId_numeroLote.numeroLote === 'L1' ? 101 : 102 })) },
  };
  return tx;
}

const base = { productoId: 1, almacenId: 5, usuarioId: 9, tipo: 'TRASPASO_SALIDA' as const };

describe('InventarioLotesService', () => {
  const svc = new InventarioLotesService();

  it('tomar() corta las porciones en orden', () => {
    const porciones = [
      { numeroLote: 'L1', cantidad: 3 }, { numeroLote: 'L2', cantidad: 5 },
    ] as Porcion[];
    expect(InventarioLotesService.tomar(porciones, 4).map((p) => [p.numeroLote, p.cantidad])).toEqual([['L1', 3], ['L2', 1]]);
    expect(InventarioLotesService.tomar(porciones, 0)).toEqual([]);
  });

  it('resto() da lo que queda después de tomar (el faltante de un traspaso, ADR-015)', () => {
    const porciones = [
      { numeroLote: 'L1', cantidad: 3 }, { numeroLote: 'L2', cantidad: 5 },
    ] as Porcion[];
    const par = (x: Porcion[]) => x.map((p) => [p.numeroLote, p.cantidad]);
    expect(par(InventarioLotesService.resto(porciones, 4))).toEqual([['L2', 4]]);
    expect(par(InventarioLotesService.resto(porciones, 0))).toEqual([['L1', 3], ['L2', 5]]);
    expect(par(InventarioLotesService.resto(porciones, 1))).toEqual([['L1', 2], ['L2', 5]]);
    expect(InventarioLotesService.resto(porciones, 8)).toEqual([]);
  });

  it('salida reparte PEPS entre lotes y lo que no cubren sale sin lote', async () => {
    const tx = txFalso({
      aplicaLote: true, existencia: 10,
      lotes: [
        { id: 1, numero_lote: 'L1', cantidad_actual: 4, costo_unitario: 8, fecha_caducidad: '2027-01-01', fecha_ingreso: '2026-12-01', proveedor_id: 3 },
        { id: 2, numero_lote: 'L2', cantidad_actual: 3, costo_unitario: 0, fecha_caducidad: null, fecha_ingreso: '2026-12-05', proveedor_id: null },
      ],
    });
    const porciones = await svc.salida(tx, { ...base, cantidad: 9 });
    expect(porciones.map((p) => [p.numeroLote, p.cantidad, p.costo])).toEqual([['L1', 4, 8], ['L2', 3, 10], [null, 2, 10]]);
    expect(porciones[0].fechaCaducidad).toBe('2027-01-01');
    expect(tx.movimientoInventario.create).toHaveBeenCalledTimes(3);
    // El último movimiento deja la existencia en 1.
    expect(tx.movimientoInventario.create.mock.calls[2][0].data.existenciaDespues).toBe(1);
    expect(tx.$executeRawUnsafe).toHaveBeenLastCalledWith(expect.stringContaining('"inventario"'), 9, 1, 5);
  });

  it('salida sin existencia suficiente falla, o con parcial saca lo que hay', async () => {
    await expect(svc.salida(txFalso({ aplicaLote: false, existencia: 2 }), { ...base, cantidad: 5 })).rejects.toThrow(BadRequestException);
    const parcial = await svc.salida(txFalso({ aplicaLote: false, existencia: 2 }), { ...base, cantidad: 5, parcial: true });
    expect(parcial.map((p) => p.cantidad)).toEqual([2]);
    const nada = await svc.salida(txFalso({ aplicaLote: false, existencia: -1 }), { ...base, cantidad: 5, parcial: true });
    expect(nada).toEqual([]);
  });

  it('entrada regresa cada porción a su lote (por número) y suma la existencia', async () => {
    const tx = txFalso({ aplicaLote: true, existencia: 1 });
    const total = await svc.entrada(tx, {
      ...base, tipo: 'TRASPASO_ENTRADA',
      porciones: [
        { loteId: 1, numeroLote: 'L1', cantidad: 2, costo: 8, fechaCaducidad: '2027-01-01', fechaIngreso: '2026-12-01', proveedorId: 3 },
        { loteId: null, numeroLote: null, cantidad: 1, costo: 10, fechaCaducidad: null, fechaIngreso: null, proveedorId: null },
      ],
    });
    expect(total).toBe(3);
    expect(tx.productoLote.upsert).toHaveBeenCalledTimes(1);
    const up = tx.productoLote.upsert.mock.calls[0][0];
    expect(up.update.cantidadActual).toEqual({ increment: 2 });
    expect(up.create.costoUnitario).toBe(8);
    expect(tx.movimientoInventario.create.mock.calls.map((c: any) => c[0].data.loteId)).toEqual([101, null]);
    expect(tx.$executeRawUnsafe).toHaveBeenLastCalledWith(expect.stringContaining('+'), 3, 1, 5);
  });

  it('caducidadAlUnir se queda con la más próxima (ADR-016)', () => {
    const cerca = new Date('2027-01-05'), lejos = new Date('2027-01-10');
    expect(caducidadAlUnir({ cantidad: 3, fechaCaducidad: lejos }, cerca)).toBe(cerca);
    expect(caducidadAlUnir({ cantidad: 3, fechaCaducidad: cerca }, lejos)).toBe(cerca);
    expect(caducidadAlUnir({ cantidad: 3, fechaCaducidad: null }, cerca)).toBe(cerca);
    expect(caducidadAlUnir({ cantidad: 3, fechaCaducidad: cerca }, null)).toBe(cerca);
    expect(caducidadAlUnir({ cantidad: 3, fechaCaducidad: null }, null)).toBeNull();
    expect(caducidadAlUnir(null, cerca)).toBe(cerca);
  });

  it('si el lote ya estaba vacío, manda la caducidad de lo que entra (ADR-016)', () => {
    const vieja = new Date('2026-01-05'), nueva = new Date('2027-01-10');
    expect(caducidadAlUnir({ cantidad: 0, fechaCaducidad: vieja }, nueva)).toBe(nueva);
    expect(caducidadAlUnir({ cantidad: 0, fechaCaducidad: vieja }, null)).toBe(vieja);
  });

  it('entrada a un lote existente conserva la caducidad más próxima y lo deja DISPONIBLE (ADR-016)', async () => {
    const tx = txFalso({ aplicaLote: true, existencia: 1 });
    tx.productoLote.findUnique.mockResolvedValue({ id: 101, cantidadActual: 4, fechaCaducidad: new Date('2027-01-10') });
    await svc.entrada(tx, {
      ...base, tipo: 'TRASPASO_ENTRADA',
      porciones: [{ loteId: null, numeroLote: 'L1', cantidad: 2, costo: 8, fechaCaducidad: '2027-01-05', fechaIngreso: null, proveedorId: null }],
    });
    const { update } = tx.productoLote.upsert.mock.calls[0][0];
    expect(update.fechaCaducidad).toEqual(new Date('2027-01-05'));
    expect(update.estatus).toBe('DISPONIBLE');
  });

  it('traspasar no acepta el mismo almacén', async () => {
    await expect(
      svc.traspasar(txFalso({ aplicaLote: false, existencia: 5 }), { productoId: 1, origenId: 2, destinoId: 2, cantidad: 1, usuarioId: 1 }),
    ).rejects.toThrow('diferentes');
  });
});
