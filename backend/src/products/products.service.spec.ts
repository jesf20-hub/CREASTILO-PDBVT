import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { ProductsService } from './products.service';
import { PrismaService } from '../prisma/prisma.service';
import { PreciosService } from '../precios/precios.service';

describe('ProductsService', () => {
  let service: ProductsService;
  const mockPrisma = {
    producto: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [ProductsService, { provide: PrismaService, useValue: mockPrisma }, { provide: PreciosService, useValue: { registrarCambiosProducto: jest.fn() } }],
    }).compile();
    service = module.get<ProductsService>(ProductsService);
  });

  describe('create', () => {
    it('rechaza un código interno duplicado', async () => {
      mockPrisma.producto.findUnique.mockResolvedValue({ id: 1 });

      await expect(
        service.create({ codigoInterno: 'P001', precioCompra: 10, precioMenudeo: 15 } as any),
      ).rejects.toThrow(ConflictException);
      expect(mockPrisma.producto.create).not.toHaveBeenCalled();
    });

    it('calcula utilidadMenudeo correctamente a partir de precioCompra/precioMenudeo', async () => {
      mockPrisma.producto.findUnique.mockResolvedValue(null);
      mockPrisma.producto.create.mockResolvedValue({ id: 1 });

      await service.create({ codigoInterno: 'P002', precioCompra: 100, precioMenudeo: 150 } as any);

      const data = mockPrisma.producto.create.mock.calls[0][0].data;
      expect(data.utilidadMenudeo).toBe(50); // (150-100)/100 * 100
      expect(data.margenUtilidad).toBe(50);
    });

    it('no divide entre cero si precioCompra es 0', async () => {
      mockPrisma.producto.findUnique.mockResolvedValue(null);
      mockPrisma.producto.create.mockResolvedValue({ id: 1 });

      await service.create({ codigoInterno: 'P003', precioCompra: 0, precioMenudeo: 150 } as any);

      const data = mockPrisma.producto.create.mock.calls[0][0].data;
      expect(data.utilidadMenudeo).toBe(0);
      expect(Number.isFinite(data.utilidadMenudeo)).toBe(true);
    });

    it('calcula utilidadMayoreo/utilidadDistribuidor solo si esos precios vienen en el DTO', async () => {
      mockPrisma.producto.findUnique.mockResolvedValue(null);
      mockPrisma.producto.create.mockResolvedValue({ id: 1 });

      await service.create({
        codigoInterno: 'P004', precioCompra: 100, precioMenudeo: 150, precioMayoreo: 130, precioDistribuidor: 110,
      } as any);

      const data = mockPrisma.producto.create.mock.calls[0][0].data;
      expect(data.utilidadMayoreo).toBe(30);
      expect(data.utilidadDistribuidor).toBe(10);
    });
  });

  describe('update', () => {
    it('rechaza si el producto no existe', async () => {
      mockPrisma.producto.findUnique.mockResolvedValue(null);
      await expect(service.update(999, {} as any)).rejects.toThrow(NotFoundException);
    });

    it('actualiza incluyendo claveProdServ si viene en el DTO', async () => {
      mockPrisma.producto.findUnique.mockResolvedValue({ id: 1 });
      mockPrisma.producto.update.mockResolvedValue({ id: 1 });

      await service.update(1, { claveProdServ: '50202306' } as any);

      expect(mockPrisma.producto.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 1 }, data: expect.objectContaining({ claveProdServ: '50202306' }) }),
      );
    });
  });
});
