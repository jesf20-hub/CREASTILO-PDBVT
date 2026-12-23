import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PreciosService } from '../precios/precios.service';
import { LIGA_VIGENTE, ordenarLigas } from '../common/utils/proveedor-preferido';
import { CreateProductDto, UpdateProductDto, ProductFilterDto } from './dto/create-product.dto';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class ProductsService {
  constructor(private prisma: PrismaService, private precios: PreciosService) {}

  async findAll(query: ProductFilterDto) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (query.search) {
      where.OR = [
        { descripcionCorta: { contains: query.search, mode: 'insensitive' } },
        { codigoInterno: { contains: query.search, mode: 'insensitive' } },
        { codigoBarras: { contains: query.search, mode: 'insensitive' } },
        { descripcionLarga: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    if (query.categoriaId) where.categoriaId = query.categoriaId;
    if (query.marcaId) where.marcaId = query.marcaId;
    if (query.estatus) where.estatus = query.estatus;

    const [data, total] = await Promise.all([
      this.prisma.producto.findMany({
        where,
        skip,
        take: limit,
        include: {
          categoria: true,
          marca: true,
          unidadMedida: true,
          proveedores: {
            where: { esPrincipal: true, ...LIGA_VIGENTE },
            include: { proveedor: { select: { id: true, razonSocial: true } } },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.producto.count({ where }),
    ]);

    return {
      data: data.map((p) => ({ ...p, proveedores: ordenarLigas(p.proveedores) })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(id: number) {
    const product = await this.prisma.producto.findUnique({
      where: { id },
      include: {
        categoria: true,
        marca: true,
        unidadMedida: true,
        proveedores: { where: LIGA_VIGENTE, include: { proveedor: true } },
        inventario: { include: { almacen: true } },
        lotes: { where: { estatus: 'DISPONIBLE', cantidadActual: { gt: 0 } }, orderBy: { fechaCaducidad: 'asc' } },
      },
    });
    if (!product) throw new NotFoundException('Producto no encontrado');
    return { ...product, proveedores: ordenarLigas(product.proveedores) };
  }

  async create(dto: CreateProductDto, usuarioId?: number) {
    const existing = await this.prisma.producto.findUnique({
      where: { codigoInterno: dto.codigoInterno },
    });
    if (existing) throw new ConflictException('El código interno ya existe');

    const utilidadMenudeo = dto.precioCompra > 0
      ? ((dto.precioMenudeo - dto.precioCompra) / dto.precioCompra) * 100
      : 0;

    const creado = await this.prisma.producto.create({
      data: {
        ...dto,
        utilidadMenudeo: Math.round(utilidadMenudeo * 100) / 100,
        utilidadMayoreo: dto.precioMayoreo && dto.precioCompra > 0
          ? Math.round(((dto.precioMayoreo - dto.precioCompra) / dto.precioCompra) * 100 * 100) / 100
          : 0,
        utilidadDistribuidor: dto.precioDistribuidor && dto.precioCompra > 0
          ? Math.round(((dto.precioDistribuidor - dto.precioCompra) / dto.precioCompra) * 100 * 100) / 100
          : 0,
        margenUtilidad: Math.round(utilidadMenudeo * 100) / 100,
      },
      include: { categoria: true, unidadMedida: true, marca: true },
    });
    await this.precios.registrarCambiosProducto(this.prisma, creado.id, null, creado, usuarioId, 'Alta del producto');
    return creado;
  }

  async update(id: number, dto: UpdateProductDto, usuarioId?: number) {
    const product = await this.prisma.producto.findUnique({ where: { id } });
    if (!product) throw new NotFoundException('Producto no encontrado');

    const actualizado = await this.prisma.producto.update({
      where: { id },
      data: dto as any,
      include: { categoria: true, unidadMedida: true, marca: true },
    });
    // Historial de precios (ADR-014): sólo los que cambiaron.
    await this.precios.registrarCambiosProducto(this.prisma, id, product, actualizado, usuarioId);
    return actualizado;
  }

  async searchBarcode(codigoBarras: string) {
    const product = await this.prisma.producto.findFirst({
      where: { codigoBarras, estatus: 'ACTIVO' },
      include: {
        categoria: true,
        unidadMedida: true,
        inventario: { include: { almacen: true }, where: { existenciaActual: { gt: 0 } } },
      },
    });
    if (!product) throw new NotFoundException('Producto no encontrado');
    return product;
  }

  async getCategories() {
    return this.prisma.categoria.findMany({
      where: { activo: true },
      include: { subcategorias: { where: { activo: true } }, _count: { select: { productos: true } } },
      orderBy: { nombre: 'asc' },
    });
  }

  async createCategory(data: { codigo: string; nombre: string; categoriaPadreId?: number }) {
    return this.prisma.categoria.create({ data });
  }

  async updateCategory(id: number, data: { codigo?: string; nombre?: string; activo?: boolean; categoriaPadreId?: number | null }) {
    return this.prisma.categoria.update({ where: { id }, data });
  }

  async getBrands() {
    return this.prisma.marca.findMany({
      where: { activo: true },
      orderBy: { nombre: 'asc' },
    });
  }

  async createBrand(data: { nombre: string }) {
    return this.prisma.marca.create({ data });
  }

  async updateBrand(id: number, data: { nombre?: string; activo?: boolean }) {
    return this.prisma.marca.update({ where: { id }, data });
  }

  async getUnits() {
    return this.prisma.unidadMedida.findMany({
      where: { activo: true },
      orderBy: { nombre: 'asc' },
    });
  }

  async createUnit(data: { codigo: string; nombre: string; abreviacion: string; tipo?: string }) {
    return this.prisma.unidadMedida.create({ data });
  }

  async updateUnit(id: number, data: { codigo?: string; nombre?: string; abreviacion?: string; tipo?: string; activo?: boolean }) {
    return this.prisma.unidadMedida.update({ where: { id }, data });
  }

  async importCsv(file: any, usuarioId?: number) {
    if (!file) throw new BadRequestException('Archivo CSV requerido');
    const csv = file.buffer.toString('utf-8');
    const lines = csv.split('\n').filter((l) => l.trim());
    if (lines.length < 2) throw new BadRequestException('CSV debe tener encabezados + al menos 1 fila');

    const headers = lines[0].split(',').map((h: string) => h.trim().toLowerCase());
    const results = { created: 0, errors: [] as string[] };

    for (let i = 1; i < lines.length; i++) {
      try {
        const values = lines[i].split(',').map((v: string) => v.trim());
        const row = headers.reduce((obj: any, h: string, idx: number) => { obj[h] = values[idx]; return obj; }, {} as any);

        const creado = await this.prisma.producto.create({
          data: {
            codigoInterno: row.codigo || row.codigo_interno || `IMP-${Date.now()}-${i}`,
            codigoBarras: row.codigo_barras || row.barcode,
            descripcionCorta: row.descripcion || row.nombre || row.descripcion_corta || 'Sin descripción',
            categoriaId: 1,
            unidadMedidaId: 1,
            precioCompra: parseFloat(row.precio_compra || row.costo || 0),
            precioMenudeo: parseFloat(row.precio_menudeo || row.precio || 0),
            iva: parseFloat(row.iva || 16),
          },
        });
        await this.precios.registrarCambiosProducto(this.prisma, creado.id, null, creado, usuarioId, 'Importación CSV');
        results.created++;
      } catch (err: any) {
        results.errors.push(`Fila ${i + 1}: ${err.message}`);
      }
    }

    return results;
  }

  async uploadImage(productId: number, file: any) {
    if (!file) throw new BadRequestException('Archivo de imagen requerido');
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowedTypes.includes(file.mimetype)) throw new BadRequestException('Formato no soportado. Use JPG, PNG, WEBP o GIF');

    const ext = file.originalname.split('.').pop();
    const filename = `prod-${productId}-${Date.now()}.${ext}`;
    const uploadDir = path.join(process.cwd(), '..', '..', 'frontend', 'public', 'productos');
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

    const filepath = path.join(uploadDir, filename);
    fs.writeFileSync(filepath, file.buffer);

    const imageUrl = `/productos/${filename}`;
    await this.prisma.producto.update({ where: { id: productId }, data: { imagenUrl: imageUrl } });

    return { imagenUrl: imageUrl, message: 'Imagen subida correctamente' };
  }
}
