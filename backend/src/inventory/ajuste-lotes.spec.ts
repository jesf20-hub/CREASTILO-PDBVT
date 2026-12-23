import { InventoryService } from './inventory.service';
import { InventarioLotesService } from '../common/services/inventario-lotes.service';

// Antes el ajuste cambiaba la existencia sin tocar los lotes y dejaban de coincidir.
describe('ajustes de conteo con lotes (ADR-016)', () => {
  let tx: any;
  let lotes: any;
  let service: InventoryService;
  const lote = {
    id: 11, productoId: 1, almacenId: 2, numeroLote: 'L1', cantidadActual: 5, costoUnitario: 8, proveedorId: 3,
    fechaCaducidad: new Date('2027-01-10T00:00:00Z'), fechaIngreso: new Date('2026-12-01T00:00:00Z'),
  };
  const dto = (x: any) => ({ productoId: 1, almacenId: 2, cantidad: 4, tipoMovimiento: 'AJUSTE_NEGATIVO', ...x });

  beforeEach(() => {
    tx = {
      inventario: { findUnique: jest.fn().mockResolvedValue({ id: 1, existenciaActual: 9, ultimoCosto: 10, costoPromedio: 9 }) },
      productoLote: { findUnique: jest.fn().mockResolvedValue(lote) },
      $queryRawUnsafe: jest.fn().mockResolvedValue([]),
    };
    lotes = { salida: jest.fn().mockResolvedValue([]), entrada: jest.fn().mockResolvedValue(4) };
    service = new InventoryService({ ...tx, $transaction: (fn: any) => fn(tx) } as any, {} as any, lotes);
  });

  it('el faltante sale por PEPS de los lotes', async () => {
    await service.adjust(dto({ observaciones: 'conteo' }), 7);
    const a = lotes.salida.mock.calls[0][1];
    expect(a).toMatchObject({ productoId: 1, almacenId: 2, cantidad: 4, tipo: 'AJUSTE_NEGATIVO', referenciaTipo: 'AJUSTE', usuarioId: 7, observaciones: 'conteo' });
    expect(a.deLotes).toBeUndefined();
  });

  it('el faltante de un lote elegido sale de ese lote', async () => {
    await service.adjust(dto({ loteId: 11 }), 7);
    expect(lotes.salida.mock.calls[0][1].deLotes).toEqual([{ loteId: 11, cantidad: 4, costo: 8 }]);
  });

  it('no deja sacar de un lote más de lo que tiene', async () => {
    await expect(service.adjust(dto({ loteId: 11, cantidad: 6 }), 7)).rejects.toThrow('El lote L1 sólo tiene 5');
    expect(lotes.salida).not.toHaveBeenCalled();
  });

  it('el sobrante con lote vuelve a ese lote', async () => {
    await service.adjust(dto({ tipoMovimiento: 'AJUSTE_POSITIVO', loteId: 11 }), 7);
    const a = lotes.entrada.mock.calls[0][1];
    expect(a).toMatchObject({ tipo: 'AJUSTE_POSITIVO', referenciaTipo: 'AJUSTE' });
    expect(a.porciones).toEqual([{
      loteId: 11, numeroLote: 'L1', cantidad: 4, costo: 8, fechaCaducidad: '2027-01-10', fechaIngreso: '2026-12-01', proveedorId: 3,
    }]);
  });

  it('el sobrante sin lote entra sin lote al último costo', async () => {
    await service.adjust(dto({ tipoMovimiento: 'AJUSTE_POSITIVO' }), 7);
    expect(lotes.entrada.mock.calls[0][1].porciones[0]).toMatchObject({ loteId: null, numeroLote: null, cantidad: 4, costo: 10 });
  });

  it('rechaza un lote de otro producto o almacén', async () => {
    tx.productoLote.findUnique.mockResolvedValue({ ...lote, almacenId: 3 });
    await expect(service.adjust(dto({ loteId: 11 }), 7)).rejects.toThrow('no es de este producto y almacén');
    tx.productoLote.findUnique.mockResolvedValue({ ...lote, productoId: 9 });
    await expect(service.adjust(dto({ tipoMovimiento: 'AJUSTE_POSITIVO', loteId: 11 }), 7)).rejects.toThrow('no es de este producto y almacén');
  });

  it('un tipo que no es ajuste se rechaza (antes sumaba existencia)', async () => {
    await expect(service.adjust(dto({ tipoMovimiento: 'MERMA' }), 7)).rejects.toThrow('Mermas');
    await expect(service.adjust(dto({ tipoMovimiento: 'SALIDA_VENTA' }), 7)).rejects.toThrow('Tipo de ajuste no válido');
  });

  it('la lista de lotes convierte los filtros de la URL a número (antes daba error 500)', async () => {
    const productoLote = { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) };
    const s = new InventoryService({ productoLote } as any, {} as any, lotes);
    await s.findLotes({ productoId: '9', almacenId: '2', estatus: 'DISPONIBLE' } as any);
    expect(productoLote.findMany.mock.calls[0][0].where).toEqual({ productoId: 9, almacenId: 2, estatus: 'DISPONIBLE' });
  });

  it('la lista de lotes puede venir de lo más reciente a lo más viejo', async () => {
    const productoLote = { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) };
    const s = new InventoryService({ productoLote } as any, {} as any, lotes);
    await s.findLotes({ estatus: 'AGOTADO', orden: 'recientes' } as any);
    expect(productoLote.findMany.mock.calls[0][0].orderBy).toEqual({ updatedAt: 'desc' });
    await s.findLotes({});
    expect(productoLote.findMany.mock.calls[1][0].orderBy).toEqual({ fechaCaducidad: 'asc' });
  });

  it('un producto sin lote se ajusta igual que antes', async () => {
    tx.producto = { findUnique: jest.fn().mockResolvedValue({ id: 1, descripcionCorta: 'Sal', aplicaLote: false }) };
    tx.$queryRawUnsafe = jest.fn().mockResolvedValue([{ existencia_actual: 9, ultimo_costo: 10 }]);
    tx.$executeRawUnsafe = jest.fn();
    tx.movimientoInventario = { create: jest.fn() };
    const real = new InventoryService({ ...tx, $transaction: (fn: any) => fn(tx) } as any, {} as any, new InventarioLotesService());
    await real.adjust(dto({}), 7);
    expect(tx.movimientoInventario.create).toHaveBeenCalledTimes(1);
    expect(tx.movimientoInventario.create.mock.calls[0][0].data).toMatchObject({
      tipoMovimiento: 'AJUSTE_NEGATIVO', loteId: null, cantidad: 4, costoUnitario: 10, existenciaAntes: 9, existenciaDespues: 5,
    });
    expect(tx.$executeRawUnsafe.mock.calls.some((c: any[]) => String(c[0]).includes('producto_lotes'))).toBe(false);
  });
});

// Una venta del mismo lote al mismo tiempo dejaba pasar el ajuste con lo que ya no había (ADR-016).
describe('ajuste por lote con una venta al mismo tiempo', () => {
  it('bloquea la existencia y luego el lote antes de revisar cuánto tiene', async () => {
    const tx: any = {
      $queryRawUnsafe: jest.fn().mockResolvedValue([]),
      inventario: { findUnique: jest.fn().mockResolvedValue({ id: 1, existenciaActual: 9, ultimoCosto: 10, costoPromedio: 9 }) },
      productoLote: { findUnique: jest.fn().mockResolvedValue({ id: 11, productoId: 1, almacenId: 2, numeroLote: 'L1', cantidadActual: 5, costoUnitario: 8 }) },
    };
    const lotes: any = { salida: jest.fn().mockResolvedValue([]) };
    const service = new InventoryService({ $transaction: (fn: any) => fn(tx) } as any, {} as any, lotes);
    await service.adjust({ productoId: 1, almacenId: 2, cantidad: 4, tipoMovimiento: 'AJUSTE_NEGATIVO', loteId: 11 } as any, 7);
    const sqls = tx.$queryRawUnsafe.mock.calls.map((c: any[]) => [String(c[0]).replace(/\s+/g, ' '), ...c.slice(1)]);
    expect(sqls[0]).toEqual([expect.stringMatching(/FROM "inventario" WHERE "producto_id" = \$1 AND "almacen_id" = \$2 FOR UPDATE/), 1, 2]);
    expect(sqls[1]).toEqual([expect.stringMatching(/FROM "producto_lotes" WHERE "id" = \$1 FOR UPDATE/), 11]);
    expect(tx.$queryRawUnsafe.mock.invocationCallOrder[1]).toBeLessThan(tx.productoLote.findUnique.mock.invocationCallOrder[0]);
  });

  it('sin lote elegido sólo bloquea la existencia', async () => {
    const tx: any = {
      $queryRawUnsafe: jest.fn().mockResolvedValue([]),
      inventario: { findUnique: jest.fn().mockResolvedValue({ id: 1, existenciaActual: 9, ultimoCosto: 10, costoPromedio: 9 }) },
      productoLote: { findUnique: jest.fn() },
    };
    const service = new InventoryService({ $transaction: (fn: any) => fn(tx) } as any, {} as any, { salida: jest.fn() } as any);
    await service.adjust({ productoId: 1, almacenId: 2, cantidad: 4, tipoMovimiento: 'AJUSTE_NEGATIVO' } as any, 7);
    expect(tx.$queryRawUnsafe).toHaveBeenCalledTimes(1);
  });
});
