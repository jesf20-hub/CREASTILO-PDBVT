import { importeDevuelto } from './importe-devolucion';
import { DevolucionesService } from './devoluciones.service';

describe('importe de lo devuelto (ADR-016)', () => {
  it('reparte el descuento del renglón en proporción', () => {
    const r = importeDevuelto({ cantidad: 10, precioUnitario: 20, descuento: 20, iva: 16 }, 5);
    expect(r.subtotal).toBeCloseTo(90);
    expect(r.iva).toBeCloseTo(14.4);
    expect(r.total).toBeCloseTo(104.4);
  });

  it('sin descuento es precio por cantidad', () => {
    expect(importeDevuelto({ cantidad: 3, precioUnitario: 10, descuento: 0, iva: 0 }, 3)).toEqual({ subtotal: 30, iva: 0, total: 30 });
  });

  it('/devoluciones no regresa el descuento que el cliente no pagó', async () => {
    const tx: any = {
      devolucion: { create: jest.fn(async ({ data }) => ({ id: 1, ...data })), update: jest.fn(async ({ data }) => data) },
      devolucionDetalle: { create: jest.fn(async ({ data }) => ({ id: 2, ...data })) },
      ventaDetalleComponente: { findMany: jest.fn().mockResolvedValue([]) },
      inventario: { upsert: jest.fn() },
      $queryRawUnsafe: jest.fn().mockResolvedValue([{ existencia_actual: 4 }]),
      $executeRawUnsafe: jest.fn(),
      movimientoInventario: { create: jest.fn() },
    };
    const prisma: any = {
      venta: { findUnique: jest.fn().mockResolvedValue({
        id: 50, folio: 'VT-50', sucursalId: 2, estatus: 'COMPLETADA', tipoVenta: 'CONTADO', clienteId: null,
        detalles: [{ id: 501, productoId: 1, loteId: null, cantidad: 10, precioUnitario: 20, descuento: 20, iva: 16, costoUnitario: 6 }],
      }) },
      devolucionDetalle: { findMany: jest.fn().mockResolvedValue([]) },
      devolucion: { findFirst: jest.fn().mockResolvedValue(null) },
      $transaction: (fn: any) => fn(tx),
    };
    const service = new DevolucionesService(prisma, { getSucursalIdsForTenant: jest.fn().mockResolvedValue(null) } as any, {} as any);
    const r: any = await service.create({ ventaId: 50, motivo: 'x', items: [{ ventaDetalleId: 501, cantidad: 5 }] }, 1);
    expect(tx.devolucion.create.mock.calls[0][0].data).toMatchObject({ subtotal: 90, iva: 14.4, total: 104.4 });
    expect(r.reembolso).toBe(104.4);
  });
});
