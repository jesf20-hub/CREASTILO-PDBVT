import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { ClientsService } from './clients.service';
import { PrismaService } from '../prisma/prisma.service';

describe('ClientsService', () => {
  let service: ClientsService;
  const mockPrisma = {
    cliente: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [ClientsService, { provide: PrismaService, useValue: mockPrisma }],
    }).compile();
    service = module.get<ClientsService>(ClientsService);
  });

  describe('create', () => {
    it('rechaza un código de cliente duplicado', async () => {
      mockPrisma.cliente.findUnique.mockResolvedValue({ id: 1 });
      await expect(service.create({ codigo: 'CLI-001' } as any)).rejects.toThrow(ConflictException);
    });
  });

  describe('update', () => {
    it('rechaza si el cliente no existe', async () => {
      mockPrisma.cliente.findUnique.mockResolvedValue(null);
      await expect(service.update(999, {} as any)).rejects.toThrow(NotFoundException);
    });
  });

  describe('importCsv', () => {
    it('rechaza si no se manda archivo', async () => {
      await expect(service.importCsv(null)).rejects.toThrow(BadRequestException);
    });

    it('rechaza un CSV sin filas de datos', async () => {
      const file = { buffer: Buffer.from('codigo,razonsocial') };
      await expect(service.importCsv(file)).rejects.toThrow('encabezados');
    });

    it('crea un cliente por cada fila válida y usa el encabezado en minúsculas', async () => {
      const csv = 'codigo,razonsocial,rfc\nCLI-1,Empresa Uno,AAA010101AAA\nCLI-2,Empresa Dos,BBB020202BBB';
      const file = { buffer: Buffer.from(csv) };
      mockPrisma.cliente.create.mockResolvedValue({});

      const result = await service.importCsv(file);

      expect(result.created).toBe(2);
      expect(result.errors).toHaveLength(0);
      expect(mockPrisma.cliente.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ codigo: 'CLI-1', razonSocial: 'Empresa Uno', rfc: 'AAA010101AAA' }) }),
      );
    });

    it('acumula errores por fila sin abortar el resto del archivo', async () => {
      const csv = 'codigo,razonsocial\nCLI-1,Empresa Uno\nCLI-2,Empresa Dos';
      const file = { buffer: Buffer.from(csv) };
      mockPrisma.cliente.create
        .mockRejectedValueOnce(new Error('código duplicado'))
        .mockResolvedValueOnce({});

      const result = await service.importCsv(file);

      expect(result.created).toBe(1);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain('código duplicado');
    });

    it('genera un código automático si la fila no trae uno', async () => {
      const csv = 'razonsocial\nSin Codigo SA';
      const file = { buffer: Buffer.from(csv) };
      mockPrisma.cliente.create.mockResolvedValue({});

      await service.importCsv(file);

      const data = mockPrisma.cliente.create.mock.calls[0][0].data;
      expect(data.codigo).toMatch(/^CLI-/);
    });
  });
});
