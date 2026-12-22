import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { PriceService } from './price.service';
import { PrismaService } from '../prisma/prisma.service';
import { PreciosService } from '../precios/precios.service';

describe('PriceService.updatePricesMasivo', () => {
  let service: PriceService;
  const mockPrisma = {
    producto: { findMany: jest.fn(), update: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [PriceService, { provide: PrismaService, useValue: mockPrisma }, { provide: PreciosService, useValue: { registrarCambiosProducto: jest.fn() } }],
    }).compile();
    service = module.get<PriceService>(PriceService);
    mockPrisma.producto.update.mockResolvedValue({});
  });

  it('rechaza si ningún producto coincide con el filtro', async () => {
    mockPrisma.producto.findMany.mockResolvedValue([]);
    await expect(
      service.updatePricesMasivo({ tipo: 'FIJO', valor: 10, campo: 'precioMenudeo', accion: 'AUMENTAR' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('PORCENTAJE + AUMENTAR incrementa el precio proporcionalmente', async () => {
    mockPrisma.producto.findMany.mockResolvedValue([{ id: 1, precioMenudeo: 100 }]);

    await service.updatePricesMasivo({ tipo: 'PORCENTAJE', valor: 10, campo: 'precioMenudeo', accion: 'AUMENTAR' });

    expect(mockPrisma.producto.update).toHaveBeenCalledWith({ where: { id: 1 }, data: { precioMenudeo: 110 } });
  });

  it('PORCENTAJE + DISMINUIR reduce el precio proporcionalmente', async () => {
    mockPrisma.producto.findMany.mockResolvedValue([{ id: 1, precioMenudeo: 100 }]);

    await service.updatePricesMasivo({ tipo: 'PORCENTAJE', valor: 20, campo: 'precioMenudeo', accion: 'DISMINUIR' });

    expect(mockPrisma.producto.update).toHaveBeenCalledWith({ where: { id: 1 }, data: { precioMenudeo: 80 } });
  });

  it('FIJO + DISMINUIR nunca deja el precio en negativo', async () => {
    mockPrisma.producto.findMany.mockResolvedValue([{ id: 1, precioMenudeo: 5 }]);

    await service.updatePricesMasivo({ tipo: 'FIJO', valor: 20, campo: 'precioMenudeo', accion: 'DISMINUIR' });

    expect(mockPrisma.producto.update).toHaveBeenCalledWith({ where: { id: 1 }, data: { precioMenudeo: 0 } });
  });

  it('ESTABLECER ignora el precio actual y usa el valor dado', async () => {
    mockPrisma.producto.findMany.mockResolvedValue([{ id: 1, precioMenudeo: 999 }]);

    await service.updatePricesMasivo({ tipo: 'FIJO', valor: 42, campo: 'precioMenudeo', accion: 'ESTABLECER' });

    expect(mockPrisma.producto.update).toHaveBeenCalledWith({ where: { id: 1 }, data: { precioMenudeo: 42 } });
  });

  it('reporta cuántos productos se actualizaron', async () => {
    mockPrisma.producto.findMany.mockResolvedValue([{ id: 1, precioMenudeo: 10 }, { id: 2, precioMenudeo: 20 }]);

    const result = await service.updatePricesMasivo({ tipo: 'FIJO', valor: 1, campo: 'precioMenudeo', accion: 'AUMENTAR' });

    expect(result.actualizados).toBe(2);
  });
});
