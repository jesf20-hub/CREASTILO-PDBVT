import { regresarDetalle, almacenDeVenta } from './inventario-venta';

/** Cancelar o devolver regresa al almacén de la venta; un paquete regresa sus componentes (ADR-014). */
describe('regresarDetalle', () => {
  function txFalso(componentes: any[]) {
    const raw: any[][] = [];
    const movimientos: any[] = [];
    const tx: any = {
      ventaDetalleComponente: { findMany: jest.fn().mockResolvedValue(componentes) },
      inventario: { upsert: jest.fn().mockResolvedValue({}) },
      $queryRawUnsafe: jest.fn().mockResolvedValue([{ existencia_actual: 5 }]),
      $executeRawUnsafe: jest.fn((sql: string, ...args: any[]) => { raw.push([sql, ...args]); return 1; }),
      movimientoInventario: { create: jest.fn(({ data }) => { movimientos.push(data); return data; }) },
    };
    return { tx, raw, movimientos };
  }
  const base = { almacenId: 9, userId: 1, referenciaTipo: 'VENTA' as const, referenciaId: 3, observaciones: 'x' };

  it('un producto normal regresa a su lote y al almacén indicado', async () => {
    const { tx, raw, movimientos } = txFalso([]);
    await regresarDetalle(tx, { ...base, detalle: { id: 1, productoId: 4, loteId: 7, cantidad: 3, costoUnitario: 10 }, cantidad: 2 });
    expect(raw.find((r) => r[0].includes('inventario'))!.slice(1)).toEqual([2, 4, 9]);
    expect(raw.find((r) => r[0].includes('producto_lotes'))!.slice(1)).toEqual([2, 7]);
    expect(movimientos[0]).toMatchObject({ productoId: 4, almacenId: 9, loteId: 7, cantidad: 2, existenciaAntes: 5, existenciaDespues: 7 });
  });

  it('un paquete regresa la parte proporcional de cada componente, no el paquete', async () => {
    const { tx, movimientos } = txFalso([
      { productoId: 20, loteId: 1, cantidad: 4, costoUnitario: 5 },
      { productoId: 21, loteId: null, cantidad: 2, costoUnitario: 8 },
    ]);
    await regresarDetalle(tx, { ...base, detalle: { id: 1, productoId: 99, loteId: null, cantidad: 2, costoUnitario: 26 }, cantidad: 1 });
    expect(movimientos.map((m) => [m.productoId, m.cantidad])).toEqual([[20, 2], [21, 1]]);
    expect(movimientos.some((m) => m.productoId === 99)).toBe(false);
  });

  it('cantidad cero no mueve nada', async () => {
    const { tx, movimientos } = txFalso([]);
    await regresarDetalle(tx, { ...base, detalle: { id: 1, productoId: 4, loteId: null, cantidad: 3, costoUnitario: 1 }, cantidad: 0 });
    expect(movimientos).toHaveLength(0);
  });

  it('ventas viejas sin almacén usan la sucursal', () => {
    expect(almacenDeVenta({ almacenId: null, sucursalId: 2 })).toBe(2);
    expect(almacenDeVenta({ almacenId: 15, sucursalId: 2 })).toBe(15);
  });
});
