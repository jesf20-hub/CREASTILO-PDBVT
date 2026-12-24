import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { ProductsService } from './products.service';
import { PrismaService } from '../prisma/prisma.service';
import { PreciosService } from '../precios/precios.service';

describe('ProductsService', () => {
  let service: ProductsService;
  const mockPrisma = {
    producto: { findUnique: jest.fn(), findMany: jest.fn(), count: jest.fn(), create: jest.fn(), update: jest.fn() },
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

  describe('proveedores del producto', () => {
    const vigente = { activo: true, proveedor: { estatus: 'ACTIVO' } };
    const liga = (proveedorId: number, ultimoCosto: number | null, esPrincipal: boolean) => ({ proveedorId, ultimoCosto, esPrincipal });

    it('findOne trae sólo ligas vigentes, preferidos primero y del más barato al más caro', async () => {
      const proveedores = [liga(1, 3, false), liga(2, null, true), liga(3, 9, true), liga(4, 8, true)];
      mockPrisma.producto.findUnique.mockResolvedValue({ id: 1, proveedores });

      const producto = await service.findOne(1);

      expect(mockPrisma.producto.findUnique.mock.calls[0][0].include.proveedores.where).toEqual(vigente);
      expect(producto.proveedores).toEqual([proveedores[3], proveedores[2], proveedores[1], proveedores[0]]);
    });

    it('findAll trae sólo los preferidos vigentes, el más barato primero', async () => {
      const proveedores = [liga(1, 9, true), liga(2, 8, true)];
      mockPrisma.producto.findMany.mockResolvedValue([{ id: 1, proveedores }]);
      mockPrisma.producto.count.mockResolvedValue(1);

      const { data } = await service.findAll({});

      expect(mockPrisma.producto.findMany.mock.calls[0][0].include.proveedores.where).toEqual({ esPrincipal: true, ...vigente });
      expect(data[0].proveedores).toEqual([proveedores[1], proveedores[0]]);
    });
  });
});
