import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { CartaPorteService } from './carta-porte.service';
import { PrismaService } from '../prisma/prisma.service';

// Regresión: antes no había ninguna validación de la clave de unidad contra el
// catálogo SAT — cualquier string pasaba, incluida una clave inexistente.
describe('CartaPorteService — validación de claves SAT', () => {
  let service: CartaPorteService;
  const mockPrisma = {
    cfdiComplemento: { findUnique: jest.fn() },
    cartaPorte: { findUnique: jest.fn(), create: jest.fn() },
    cfdiCatalogo: { findMany: jest.fn() },
    producto: { findMany: jest.fn() },
  };

  const baseDto = {
    cfdiId: 1,
    ubicaciones: [{ tipoUbicacion: 'Origen', estado: 'CDMX', cp: '01000' }],
    mercancias: [{ descripcion: 'Refresco', cantidad: 10, unidad: 'H87' }],
  } as any;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [CartaPorteService, { provide: PrismaService, useValue: mockPrisma }],
    }).compile();
    service = module.get<CartaPorteService>(CartaPorteService);
    mockPrisma.cfdiComplemento.findUnique.mockResolvedValue({ id: 1 });
    mockPrisma.cartaPorte.findUnique.mockResolvedValue(null);
  });

  it('rechaza una clave de unidad que no está en el catálogo sembrado', async () => {
    mockPrisma.cfdiCatalogo.findMany.mockResolvedValue([]); // nada coincide

    await expect(
      service.create({ ...baseDto, mercancias: [{ descripcion: 'X', cantidad: 1, unidad: 'ZZZ' }] }),
    ).rejects.toThrow(BadRequestException);
    expect(mockPrisma.cartaPorte.create).not.toHaveBeenCalled();
  });

  it('acepta una clave de unidad válida (H87 = Pieza)', async () => {
    mockPrisma.cfdiCatalogo.findMany.mockResolvedValue([{ codigo: 'H87' }]);
    mockPrisma.cartaPorte.create.mockResolvedValue({ id: 1, ...baseDto });

    await service.create(baseDto);

    expect(mockPrisma.cartaPorte.create).toHaveBeenCalled();
  });

  it('usa H87 por defecto si la mercancía no trae unidad', async () => {
    mockPrisma.cfdiCatalogo.findMany.mockResolvedValue([{ codigo: 'H87' }]);
    mockPrisma.cartaPorte.create.mockResolvedValue({ id: 1 });

    await service.create({ ...baseDto, mercancias: [{ descripcion: 'X', cantidad: 1 }] });

    expect(mockPrisma.cfdiCatalogo.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tipo: 'CLAVE_UNIDAD', codigo: { in: ['H87'] } } }),
    );
  });

  it('rechaza si el CFDI no existe', async () => {
    mockPrisma.cfdiComplemento.findUnique.mockResolvedValue(null);

    await expect(service.create(baseDto)).rejects.toThrow(NotFoundException);
  });

  it('rechaza si el CFDI ya tiene carta porte', async () => {
    mockPrisma.cartaPorte.findUnique.mockResolvedValue({ id: 5 });

    await expect(service.create(baseDto)).rejects.toThrow('ya tiene Carta Porte');
  });

  // Regresión: agregado en ADR-008 — antes ninguna mercancía se validaba contra
  // el catálogo c_ClaveProdServ del SAT porque Producto no tenía ese campo.
  describe('clave de producto/servicio (claveProdServ)', () => {
    it('rechaza si el producto ligado no tiene claveProdServ capturada', async () => {
      mockPrisma.cfdiCatalogo.findMany.mockResolvedValue([{ codigo: 'H87' }]);
      mockPrisma.producto.findMany.mockResolvedValue([{ id: 10, descripcionCorta: 'Refresco', claveProdServ: null }]);

      await expect(
        service.create({ ...baseDto, mercancias: [{ productoId: 10, descripcion: 'Refresco', cantidad: 1, unidad: 'H87' }] }),
      ).rejects.toThrow(/clave de producto\/servicio/i);
      expect(mockPrisma.cartaPorte.create).not.toHaveBeenCalled();
    });

    it('acepta si el producto ligado sí tiene claveProdServ', async () => {
      mockPrisma.cfdiCatalogo.findMany.mockResolvedValue([{ codigo: 'H87' }]);
      mockPrisma.producto.findMany.mockResolvedValue([{ id: 10, descripcionCorta: 'Refresco', claveProdServ: '50202306' }]);
      mockPrisma.cartaPorte.create.mockResolvedValue({ id: 1 });

      await service.create({ ...baseDto, mercancias: [{ productoId: 10, descripcion: 'Refresco', cantidad: 1, unidad: 'H87' }] });

      expect(mockPrisma.cartaPorte.create).toHaveBeenCalled();
    });

    it('no valida nada si la mercancía no está ligada a un producto (solo descripción libre)', async () => {
      mockPrisma.cfdiCatalogo.findMany.mockResolvedValue([{ codigo: 'H87' }]);
      mockPrisma.cartaPorte.create.mockResolvedValue({ id: 1 });

      await service.create(baseDto); // baseDto.mercancias no trae productoId

      expect(mockPrisma.producto.findMany).not.toHaveBeenCalled();
      expect(mockPrisma.cartaPorte.create).toHaveBeenCalled();
    });
  });
});
