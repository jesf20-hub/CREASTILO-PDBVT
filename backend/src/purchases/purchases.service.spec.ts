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
      productoLote: { create: jest.fn() },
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

  it('atribuye la CxP a la sucursal de la orden de compra', async () => {
    await service.receive(dto as any, 42);

    expect(tx.cuentaPagar.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ sucursalId: 3 }) }),
    );
  });
});
