import { Test, TestingModule } from '@nestjs/testing';
import { InventoryService } from './inventory.service';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { InventarioLotesService } from '../common/services/inventario-lotes.service';

// Regresión: antes getInventory()/getMovements() solo filtraban por almacenId si
// el cliente lo mandaba explícitamente — nunca por el tenant del usuario. Ver
// docs/vault/Decisiones/ADR-006-aislamiento-multi-tenant.md
describe('InventoryService — aislamiento por tenant', () => {
  let service: InventoryService;
  const mockPrisma = {
    inventario: { findMany: jest.fn(), count: jest.fn(), fields: { existenciaMinima: 'x', puntoReorden: 'y' } },
    movimientoInventario: { findMany: jest.fn(), count: jest.fn() },
    tenantSucursal: { findMany: jest.fn() },
    almacen: { findMany: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InventoryService,
        TenantScopeService,
        InventarioLotesService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get<InventoryService>(InventoryService);
    mockPrisma.inventario.findMany.mockResolvedValue([]);
    mockPrisma.inventario.count.mockResolvedValue(0);
  });

  it('no restringe nada si el usuario no tiene tenant', async () => {
    await service.getInventory({} as any, null);

    const where = mockPrisma.inventario.findMany.mock.calls[0][0].where;
    expect(where.almacenId).toBeUndefined();
    expect(mockPrisma.tenantSucursal.findMany).not.toHaveBeenCalled();
  });

  it('restringe a los almacenes del tenant cuando no se pide un almacén específico', async () => {
    mockPrisma.tenantSucursal.findMany.mockResolvedValue([{ sucursalId: 1 }]);
    mockPrisma.almacen.findMany.mockResolvedValue([{ id: 10 }, { id: 11 }]);

    await service.getInventory({} as any, 7);

    const where = mockPrisma.inventario.findMany.mock.calls[0][0].where;
    expect(where.almacenId).toEqual({ in: [10, 11] });
  });

  it('devuelve vacío si se pide un almacenId que no pertenece al tenant (no lo filtra por error)', async () => {
    mockPrisma.tenantSucursal.findMany.mockResolvedValue([{ sucursalId: 1 }]);
    mockPrisma.almacen.findMany.mockResolvedValue([{ id: 10 }]);

    const result = await service.getInventory({ almacenId: 999 } as any, 7);

    expect(result).toEqual({ data: [], total: 0, page: 1, limit: 20, totalPages: 0 });
    expect(mockPrisma.inventario.findMany).not.toHaveBeenCalled();
  });

  it('permite el almacenId pedido si sí pertenece al tenant', async () => {
    mockPrisma.tenantSucursal.findMany.mockResolvedValue([{ sucursalId: 1 }]);
    mockPrisma.almacen.findMany.mockResolvedValue([{ id: 10 }]);

    await service.getInventory({ almacenId: 10 } as any, 7);

    const where = mockPrisma.inventario.findMany.mock.calls[0][0].where;
    expect(where.almacenId).toBe(10);
  });
});
