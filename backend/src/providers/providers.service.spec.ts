import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { ProvidersService } from './providers.service';
import { PrismaService } from '../prisma/prisma.service';

describe('ProvidersService', () => {
  let service: ProvidersService;
  const mockPrisma = {
    proveedor: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [ProvidersService, { provide: PrismaService, useValue: mockPrisma }],
    }).compile();
    service = module.get<ProvidersService>(ProvidersService);
  });

  describe('create', () => {
    it('rechaza un código de proveedor duplicado', async () => {
      mockPrisma.proveedor.findUnique.mockResolvedValueOnce({ id: 1 }); // primera llamada: busca por código
      await expect(service.create({ codigo: 'PROV-1', rfc: 'AAA010101AAA' } as any)).rejects.toThrow(ConflictException);
      expect(mockPrisma.proveedor.create).not.toHaveBeenCalled();
    });

    it('rechaza un RFC ya registrado, aunque el código sea único', async () => {
      mockPrisma.proveedor.findUnique
        .mockResolvedValueOnce(null) // código: libre
        .mockResolvedValueOnce({ id: 2 }); // rfc: ya existe

      await expect(service.create({ codigo: 'PROV-2', rfc: 'AAA010101AAA' } as any)).rejects.toThrow('RFC');
      expect(mockPrisma.proveedor.create).not.toHaveBeenCalled();
    });

    it('crea el proveedor si código y RFC están libres', async () => {
      mockPrisma.proveedor.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
      mockPrisma.proveedor.create.mockResolvedValue({ id: 3 });

      const result = await service.create({ codigo: 'PROV-3', rfc: 'CCC030303CCC' } as any);

      expect(result.id).toBe(3);
    });
  });

  describe('update', () => {
    it('rechaza si el proveedor no existe', async () => {
      mockPrisma.proveedor.findUnique.mockResolvedValue(null);
      await expect(service.update(999, {} as any)).rejects.toThrow(NotFoundException);
    });
  });

  describe('importCsv', () => {
    it('crea un proveedor por fila y prefija el código autogenerado con PROV-', async () => {
      const csv = 'razonsocial\nProveedor Sin Codigo';
      mockPrisma.proveedor.create.mockResolvedValue({});

      const result = await service.importCsv({ buffer: Buffer.from(csv) });

      expect(result.created).toBe(1);
      const data = mockPrisma.proveedor.create.mock.calls[0][0].data;
      expect(data.codigo).toMatch(/^PROV-/);
    });
  });
});
