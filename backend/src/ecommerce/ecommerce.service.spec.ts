import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { EcommerceService } from './ecommerce.service';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';

// Regresión: antes `almacenId: 1` estaba hardcodeado en todo el módulo — asumía que
// el almacén con ID 1 siempre era el de la tienda en línea.
describe('EcommerceService — almacén dinámico', () => {
  let service: EcommerceService;
  const mockPrisma = {
    almacen: { findFirst: jest.fn() },
    producto: { findMany: jest.fn(), count: jest.fn() },
    ordenEcommerce: { create: jest.fn(), findMany: jest.fn(), count: jest.fn(), findFirst: jest.fn() },
    tenantSucursal: { findMany: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [EcommerceService, TenantScopeService, { provide: PrismaService, useValue: mockPrisma }],
    }).compile();
    service = module.get<EcommerceService>(EcommerceService);
  });

  it('rechaza el checkout si no hay ningún almacén activo configurado', async () => {
    mockPrisma.almacen.findFirst.mockResolvedValue(null);

    await expect(
      service.checkout({ items: [{ productoId: 1, cantidad: 1 }] }),
    ).rejects.toThrow(BadRequestException);
  });

  it('usa el almacén tipo PRINCIPAL activo, no un ID fijo', async () => {
    mockPrisma.almacen.findFirst.mockResolvedValueOnce({ id: 7, sucursalId: 3 }); // primera llamada: busca PRINCIPAL
    mockPrisma.producto.findMany.mockResolvedValue([]);

    await expect(
      service.getPublicProducts({}),
    ).resolves.toBeDefined();

    expect(mockPrisma.almacen.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { activo: true, tipo: 'PRINCIPAL' } }),
    );
    expect(mockPrisma.producto.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          inventario: expect.objectContaining({ where: { almacenId: 7 } }),
        }),
      }),
    );
  });

  it('cae a cualquier almacén activo si no hay ninguno tipo PRINCIPAL', async () => {
    mockPrisma.almacen.findFirst
      .mockResolvedValueOnce(null) // no hay PRINCIPAL
      .mockResolvedValueOnce({ id: 12, sucursalId: 2 }); // fallback: cualquier activo
    mockPrisma.producto.findMany.mockResolvedValue([]);

    await service.getPublicProducts({});

    expect(mockPrisma.almacen.findFirst).toHaveBeenCalledTimes(2);
  });

  // Regresión: antes OrdenEcommerce no tenía sucursalId — el panel admin no se
  // podía acotar por tenant porque ventaId es opcional (una orden empieza
  // PENDIENTE sin venta). Ver docs/vault/Decisiones/ADR-007.
  it('checkout atribuye la orden a la sucursal del almacén de la tienda', async () => {
    mockPrisma.almacen.findFirst.mockResolvedValueOnce({ id: 7, sucursalId: 3 });
    mockPrisma.producto.findMany.mockResolvedValue([
      { id: 1, precioMenudeo: 10, iva: 16, inventario: [{ existenciaActual: 100 }] },
    ]);
    mockPrisma.ordenEcommerce.create.mockResolvedValue({ id: 1, folio: 'WEB-1' });

    await service.checkout({ items: [{ productoId: 1, cantidad: 1 }] });

    expect(mockPrisma.ordenEcommerce.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ sucursalId: 3 }) }),
    );
  });

  describe('panel admin — aislamiento por tenant', () => {
    beforeEach(() => {
      mockPrisma.ordenEcommerce.findMany.mockResolvedValue([]);
      mockPrisma.ordenEcommerce.count.mockResolvedValue(0);
    });

    it('getOrdenes sin tenant no restringe', async () => {
      await service.getOrdenes({}, null);
      const where = mockPrisma.ordenEcommerce.findMany.mock.calls[0][0].where;
      expect(where.sucursalId).toBeUndefined();
    });

    it('getOrdenes con tenant filtra por sucursal', async () => {
      mockPrisma.tenantSucursal.findMany.mockResolvedValue([{ sucursalId: 3 }]);
      await service.getOrdenes({}, 9);
      const where = mockPrisma.ordenEcommerce.findMany.mock.calls[0][0].where;
      expect(where.sucursalId).toEqual({ in: [3] });
    });

    it('getOrden no encuentra una orden fuera del alcance del tenant', async () => {
      mockPrisma.tenantSucursal.findMany.mockResolvedValue([{ sucursalId: 3 }]);
      mockPrisma.ordenEcommerce.findFirst.mockResolvedValue(null);

      await expect(service.getOrden(999, 9)).rejects.toThrow('Orden no encontrada');
      expect(mockPrisma.ordenEcommerce.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 999, sucursalId: { in: [3] } } }),
      );
    });
  });
});
