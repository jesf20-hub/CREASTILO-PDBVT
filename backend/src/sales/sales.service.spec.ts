import { Test, TestingModule } from '@nestjs/testing';
import { SalesService } from './sales.service';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsGateway } from '../websockets/websockets.gateway';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { SupervisorService } from '../common/services/supervisor.service';
import { VentaEngineService } from './venta-engine.service';

describe('SalesService', () => {
  let service: SalesService;
  const mockPrisma = {
    venta: { findMany: jest.fn(), count: jest.fn(), findFirst: jest.fn() },
    tenantSucursal: { findMany: jest.fn() },
  };
  const mockNotifications = { emitToUser: jest.fn(), emitToAll: jest.fn(), broadcast: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SalesService,
        TenantScopeService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: NotificationsGateway, useValue: mockNotifications },
        { provide: VentaEngineService, useValue: { registrar: jest.fn() } },
        { provide: SupervisorService, useValue: { aprobador: jest.fn(), registrar: jest.fn() } },
      ],
    }).compile();
    service = module.get<SalesService>(SalesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // Regresión: antes findAll() no filtraba por sucursal/tenant en absoluto —
  // cualquier usuario con permiso sales.read veía las ventas de todas las
  // sucursales. Ver docs/vault/Decisiones/ADR-006-aislamiento-multi-tenant.md
  describe('aislamiento por tenant', () => {
    beforeEach(() => {
      mockPrisma.venta.findMany.mockResolvedValue([]);
      mockPrisma.venta.count.mockResolvedValue(0);
    });

    it('no restringe nada si el usuario no tiene tenant (comportamiento previo intacto)', async () => {
      await service.findAll({} as any, null);

      const where = mockPrisma.venta.findMany.mock.calls[0][0].where;
      expect(where.sucursalId).toBeUndefined();
      expect(mockPrisma.tenantSucursal.findMany).not.toHaveBeenCalled();
    });

    it('restringe a las sucursales del tenant cuando el usuario sí tiene uno', async () => {
      mockPrisma.tenantSucursal.findMany.mockResolvedValue([{ sucursalId: 2 }, { sucursalId: 4 }]);

      await service.findAll({} as any, 7);

      const where = mockPrisma.venta.findMany.mock.calls[0][0].where;
      expect(where.sucursalId).toEqual({ in: [2, 4] });
    });

    it('findOne no encuentra una venta fuera del alcance del tenant', async () => {
      mockPrisma.tenantSucursal.findMany.mockResolvedValue([{ sucursalId: 2 }]);
      mockPrisma.venta.findFirst.mockResolvedValue(null); // Prisma no la regresa: no matchea el where

      const result = await service.findOne(999, 7).catch((e) => e);

      expect(mockPrisma.venta.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 999, sucursalId: { in: [2] } } }),
      );
      expect(result).toBeInstanceOf(Error);
    });
  });
});
