import { Test, TestingModule } from '@nestjs/testing';
import { PurchasesService } from './purchases.service';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';

// Regresión: `cuentaPagar.create` usaba `recepcion.id` como facturaProveedorId en
// vez del id de la FacturaProveedor recién creada (nunca se capturaba en variable)
// — apuntaba a la tabla equivocada. Ver docs/vault/Decisiones/ADR-007.
describe('PurchasesService.receive — factura y CxP correctas', () => {
  let service: PurchasesService;

  const orden = {
    id: 1,
    proveedorId: 5,
    sucursalId: 3,
    almacenDestinoId: 7,
    folio: 'OC-001',
    estatus: 'APROBADA',
    detalles: [{ id: 100, productoId: 501, cantidadOrdenada: 10, cantidadRecibida: 0 }],
  };

  const dto = {
    ordenCompraId: 1,
    facturaProveedor: 'FAC-100',
    facturaFecha: new Date(),
    facturaMonto: 116,
    items: [{ productoId: 501, cantidadRecibida: 10, cantidadAceptada: 10, cantidadRechazada: 0, costoUnitario: 10 }],
  };

  let tx: any;

  beforeEach(async () => {
    tx = {
      productoLote: { findUnique: jest.fn().mockResolvedValue(null), upsert: jest.fn(async () => ({ id: 77 })) },
      movimientoInventario: { create: jest.fn() },
      inventario: { upsert: jest.fn() },
      ordenCompraDetalle: { update: jest.fn() },
      ordenCompra: { update: jest.fn() },
      recepcionCompra: { create: jest.fn().mockResolvedValue({ id: 999, subtotal: 100, iva: 16, total: 116 }) },
      facturaProveedor: { create: jest.fn().mockResolvedValue({ id: 555 }) }, // id distinto al de recepcion (999) a propósito
      cuentaPagar: { create: jest.fn() },
    };

    const mockPrisma = {
      ordenCompra: { findUnique: jest.fn().mockResolvedValue(orden) },
      recepcionCompra: { findFirst: jest.fn().mockResolvedValue(null) }, // usado por generateFolio()
      $transaction: jest.fn((cb: any) => cb(tx)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PurchasesService,
        TenantScopeService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get<PurchasesService>(PurchasesService);
  });

  it('usa el id de la FacturaProveedor recién creada, no el de la recepción', async () => {
    await service.receive(dto as any, 42);

    expect(tx.cuentaPagar.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ facturaProveedorId: 555 }) }),
    );
  });

  it('recibir un lote que ya existe lo suma con la caducidad más próxima y costo promedio (ADR-016)', async () => {
    // Antes tronaba por el único (producto, almacén, número de lote).
    tx.productoLote.findUnique.mockResolvedValue({ id: 77, cantidadActual: 10, costoUnitario: 8, fechaCaducidad: new Date('2027-01-10') });
    const items = [{ ...dto.items[0], costoUnitario: 12, loteNumero: 'L1', loteFechaCaducidad: new Date('2027-01-05') }];
    await service.receive({ ...dto, items } as any, 42);
    const { where, update } = tx.productoLote.upsert.mock.calls[0][0];
    expect(where).toEqual({ productoId_almacenId_numeroLote: { productoId: 501, almacenId: 7, numeroLote: 'L1' } });
    expect(update).toEqual({
      cantidadActual: { increment: 10 }, cantidadInicial: { increment: 10 }, costoUnitario: 10,
      fechaCaducidad: new Date('2027-01-05'), estatus: 'DISPONIBLE',
    });
    expect(tx.movimientoInventario.create.mock.calls[0][0].data.loteId).toBe(77);
  });

  it('si no se aceptó nada, no crea un lote vacío (ADR-016)', async () => {
    const items = [{ ...dto.items[0], cantidadAceptada: 0, cantidadRechazada: 10, loteNumero: 'L1' }];
    await service.receive({ ...dto, items } as any, 42);
    expect(tx.productoLote.upsert).not.toHaveBeenCalled();
  });

  it('atribuye la CxP a la sucursal de la orden de compra', async () => {
    await service.receive(dto as any, 42);

    expect(tx.cuentaPagar.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ sucursalId: 3 }) }),
    );
  });
});
