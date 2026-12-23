import { Test, TestingModule } from '@nestjs/testing';
import { PedidosService } from './pedidos.service';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { InventarioLotesService } from '../common/services/inventario-lotes.service';
import { VisitasService } from '../visitas/visitas.service';

// Convertir un pedido en venta bajaba la existencia con SQL directo, sin tocar los lotes,
// y sacaba del almacén con el id de la sucursal.
describe('PedidosService.convertirAVenta — lotes', () => {
  let service: PedidosService;
  let tx: any;
  let lotes: { salida: jest.Mock };

  const pedido = {
    id: 1, folio: 'PD-1', estatus: 'PENDIENTE', sucursalId: 2, clienteId: 9,
    detalles: [{ productoId: 501, cantidad: 10, precioUnitario: 20, cantidadEntregada: 0, cantidadEnTransito: 0 }],
  };

  beforeEach(async () => {
    tx = {
      producto: { findUnique: jest.fn().mockResolvedValue({ id: 501, iva: 0, descripcionCorta: 'Frijol' }) },
      almacen: { findMany: jest.fn().mockResolvedValue([{ id: 5, tipo: 'PRINCIPAL' }]) },
      venta: { create: jest.fn().mockResolvedValue({ id: 77, folio: 'VT-1', total: 200 }), findFirst: jest.fn().mockResolvedValue(null) },
      ventaDetalle: { createMany: jest.fn() },
      pedido: { update: jest.fn() },
      $queryRawUnsafe: jest.fn(),
      $executeRawUnsafe: jest.fn(),
      movimientoInventario: { create: jest.fn() },
    };
    lotes = {
      salida: jest.fn().mockResolvedValue([
        { loteId: 31, numeroLote: 'A', cantidad: 6, costo: 8, fechaCaducidad: null, fechaIngreso: null, proveedorId: null },
        { loteId: 32, numeroLote: 'B', cantidad: 4, costo: 9, fechaCaducidad: null, fechaIngreso: null, proveedorId: null },
      ]),
    };
    const prisma = {
      pedido: { findFirst: jest.fn().mockResolvedValue(pedido) },
      venta: { findFirst: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn((cb: any) => cb(tx)),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PedidosService,
        TenantScopeService,
        { provide: PrismaService, useValue: prisma },
        { provide: InventarioLotesService, useValue: lotes },
        { provide: VisitasService, useValue: {} },
      ],
    }).compile();
    service = module.get(PedidosService);
  });

  it('saca de los lotes, del almacén principal de la sucursal, con la venta como referencia', async () => {
    await service.convertirAVenta(1, 42);

    expect(lotes.salida).toHaveBeenCalledWith(tx, expect.objectContaining({
      productoId: 501, almacenId: 5, cantidad: 10, tipo: 'SALIDA_VENTA', referenciaTipo: 'VENTA', referenciaId: 77, usuarioId: 42,
    }));
    expect(tx.$executeRawUnsafe).not.toHaveBeenCalled();
    expect(tx.venta.create.mock.calls[0][0].data).toMatchObject({ almacenId: 5, subtotal: 200, iva: 0, total: 200 });
  });

  it('deja un renglón de venta por lote, con su costo', async () => {
    await service.convertirAVenta(1, 42);

    const { data } = tx.ventaDetalle.createMany.mock.calls[0][0];
    expect(data).toEqual([
      expect.objectContaining({ ventaId: 77, productoId: 501, loteId: 31, cantidad: 6, precioUnitario: 20, subtotal: 120, total: 120, costoUnitario: 8, utilidad: 72 }),
      expect.objectContaining({ ventaId: 77, productoId: 501, loteId: 32, cantidad: 4, precioUnitario: 20, subtotal: 80, total: 80, costoUnitario: 9, utilidad: 44 }),
    ]);
  });
});
