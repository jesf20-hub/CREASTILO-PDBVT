import { Test, TestingModule } from '@nestjs/testing';
import { TenantScopeService } from './tenant-scope.service';
import { PrismaService } from '../../prisma/prisma.service';

describe('TenantScopeService', () => {
  let service: TenantScopeService;
  const mockPrisma = {
    tenantSucursal: { findMany: jest.fn() },
    almacen: { findMany: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [TenantScopeService, { provide: PrismaService, useValue: mockPrisma }],
    }).compile();
    service = module.get<TenantScopeService>(TenantScopeService);
  });

  describe('getSucursalIdsForTenant', () => {
    it('devuelve null (sin restricción) si el usuario no tiene tenant', async () => {
      const result = await service.getSucursalIdsForTenant(null);
      expect(result).toBeNull();
      expect(mockPrisma.tenantSucursal.findMany).not.toHaveBeenCalled();
    });

    it('devuelve null si el tenant no tiene sucursales asignadas (no bloquea)', async () => {
      mockPrisma.tenantSucursal.findMany.mockResolvedValue([]);
      const result = await service.getSucursalIdsForTenant(5);
      expect(result).toBeNull();
    });

    it('devuelve los ids de sucursal del tenant', async () => {
      mockPrisma.tenantSucursal.findMany.mockResolvedValue([{ sucursalId: 1 }, { sucursalId: 3 }]);
      const result = await service.getSucursalIdsForTenant(5);
      expect(result).toEqual([1, 3]);
      expect(mockPrisma.tenantSucursal.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { tenantId: 5 } }),
      );
    });
  });

  describe('getAlmacenIdsForTenant', () => {
    it('devuelve null si el usuario no tiene tenant', async () => {
      const result = await service.getAlmacenIdsForTenant(null);
      expect(result).toBeNull();
      expect(mockPrisma.almacen.findMany).not.toHaveBeenCalled();
    });

    it('resuelve almacenes a partir de las sucursales del tenant', async () => {
      mockPrisma.tenantSucursal.findMany.mockResolvedValue([{ sucursalId: 1 }]);
      mockPrisma.almacen.findMany.mockResolvedValue([{ id: 10 }, { id: 11 }]);

      const result = await service.getAlmacenIdsForTenant(5);

      expect(result).toEqual([10, 11]);
      expect(mockPrisma.almacen.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { sucursalId: { in: [1] } } }),
      );
    });

    it('devuelve null si el tenant no tiene almacenes resolubles', async () => {
      mockPrisma.tenantSucursal.findMany.mockResolvedValue([{ sucursalId: 1 }]);
      mockPrisma.almacen.findMany.mockResolvedValue([]);

      const result = await service.getAlmacenIdsForTenant(5);

      expect(result).toBeNull();
    });
  });

  describe('applyScope', () => {
    it('no modifica el where si sucursalIds es null', () => {
      const where = { estatus: 'COMPLETADA' };
      const result = service.applyScope(where, null);
      expect(result).toEqual({ estatus: 'COMPLETADA' });
    });

    it('agrega el filtro sucursalId: { in: [...] }', () => {
      const where: any = { estatus: 'COMPLETADA' };
      const result = service.applyScope(where, [1, 2]);
      expect(result).toEqual({ estatus: 'COMPLETADA', sucursalId: { in: [1, 2] } });
    });

    it('respeta un campo distinto de sucursalId cuando se indica', () => {
      const where: any = {};
      const result = service.applyScope(where, [1, 2], 'almacenId');
      expect(result).toEqual({ almacenId: { in: [1, 2] } });
    });
  });
});
