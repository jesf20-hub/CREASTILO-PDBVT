import { Test, TestingModule } from '@nestjs/testing';
import { CortesService } from './cortes.service';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';

// Regresión: aislamiento por tenant agregado en la ronda de continuación del
// checklist de ADR-006. Cubre el patrón "sucursalId explícito fuera de alcance"
// que también usan cajas y pospdv (mismo helper repetido).
describe('CortesService — aislamiento por tenant', () => {
  let service: CortesService;
  const mockPrisma = {
    corteCaja: { findMany: jest.fn(), count: jest.fn(), findFirst: jest.fn() },
    tenantSucursal: { findMany: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CortesService,
        TenantScopeService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get<CortesService>(CortesService);
    mockPrisma.corteCaja.findMany.mockResolvedValue([]);
    mockPrisma.corteCaja.count.mockResolvedValue(0);
  });

  describe('findAll', () => {
    it('sin tenant no restringe', async () => {
      await service.findAll({}, null);
      const where = mockPrisma.corteCaja.findMany.mock.calls[0][0].where;
      expect(where.sucursalId).toBeUndefined();
    });

    it('con tenant y sin sucursalId explícito, restringe a las sucursales del tenant', async () => {
      mockPrisma.tenantSucursal.findMany.mockResolvedValue([{ sucursalId: 2 }]);
      await service.findAll({}, 9);
      const where = mockPrisma.corteCaja.findMany.mock.calls[0][0].where;
      expect(where.sucursalId).toEqual({ in: [2] });
    });

    it('si se pide un sucursalId fuera del alcance del tenant, responde vacío sin consultar', async () => {
      mockPrisma.tenantSucursal.findMany.mockResolvedValue([{ sucursalId: 2 }]);
      const result = await service.findAll({ sucursalId: 99 }, 9);
      expect(result).toEqual({ data: [], total: 0, page: 1, limit: 20, totalPages: 0 });
      expect(mockPrisma.corteCaja.findMany).not.toHaveBeenCalled();
    });
  });

  describe('findCurrent', () => {
    it('devuelve null si el sucursalId pedido no pertenece al tenant', async () => {
      mockPrisma.tenantSucursal.findMany.mockResolvedValue([{ sucursalId: 2 }]);
      const result = await service.findCurrent(99, 9);
      expect(result).toBeNull();
      expect(mockPrisma.corteCaja.findFirst).not.toHaveBeenCalled();
    });

    it('consulta normalmente si el sucursalId sí pertenece al tenant', async () => {
      mockPrisma.tenantSucursal.findMany.mockResolvedValue([{ sucursalId: 2 }]);
      mockPrisma.corteCaja.findFirst.mockResolvedValue({ id: 1 });
      const result = await service.findCurrent(2, 9);
      expect(result).toEqual({ id: 1 });
    });
  });
});
