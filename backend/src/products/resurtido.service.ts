import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { LIGA_VIGENTE, ordenarLigas } from '../common/utils/proveedor-preferido';
import { esTienda, sucursalDeTienda } from '../sync/modo';
import { FiltroResurtidoDto, GuardarMinimosDto, GuardarProveedorDto } from './dto/resurtido.dto';

const LIGA = {
  proveedorId: true,
  esPrincipal: true,
  ultimoCosto: true,
  proveedor: { select: { razonSocial: true } },
} satisfies Prisma.ProductoProveedorSelect;

const MINIMOS = {
  almacenId: true,
  existenciaActual: true,
  puntoReorden: true,
  existenciaMaxima: true,
} satisfies Prisma.InventarioSelect;

/** Captura de proveedores, costo y punto de reorden: lo que usan los agentes para resurtir. */
@Injectable()
export class ResurtidoService {
  constructor(
    private prisma: PrismaService,
    private tenantScope: TenantScopeService,
  ) {}

  async listar(query: FiltroResurtidoDto, tenantId: number | null | undefined) {
    const { almacenId, search, filtro, page = 1, limit = 20 } = query;
    const almacen = await this.exigirAlmacen(almacenId, tenantId);

    // Un paquete no tiene existencia propia: se resurten sus componentes
    const where: Prisma.ProductoWhereInput = { estatus: 'ACTIVO', esCompuesto: false };
    if (search) {
      const contiene = { contains: search, mode: 'insensitive' as const };
      where.OR = [
        { descripcionCorta: contiene },
        { codigoInterno: contiene },
        { codigoBarras: contiene },
        { descripcionLarga: contiene },
      ];
    }
    if (filtro === 'sin-proveedor') where.proveedores = { none: LIGA_VIGENTE };
    // Sin renglón de inventario o con punto de reorden 0
    if (filtro === 'sin-reorden') where.inventario = { none: { almacenId, puntoReorden: { gt: 0 } } };

    const [productos, total, conServidor] = await Promise.all([
      this.prisma.producto.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ descripcionCorta: 'asc' }, { id: 'asc' }],
        include: {
          unidadMedida: { select: { nombre: true } },
          proveedores: { where: LIGA_VIGENTE, select: LIGA },
          inventario: { where: { almacenId }, select: MINIMOS },
        },
      }),
      this.prisma.producto.count({ where }),
      this.sucursalesConServidor(),
    ]);

    return {
      data: productos.map((p) => ({
        productoId: p.id,
        codigoInterno: p.codigoInterno,
        descripcion: p.descripcionCorta,
        unidad: p.unidadMedida.nombre,
        precioCompra: Number(p.precioCompra),
        ...minimos(p.inventario[0]),
        proveedores: proveedores(p.proveedores),
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      soloLectura: conServidor.has(almacen.sucursalId),
    };
  }

  /** Almacenes con punto de reorden: activos, sin vehículos y del alcance; en una tienda, los suyos. */
  async almacenes(tenantId: number | null | undefined) {
    const ids = await this.tenantScope.getAlmacenIdsForTenant(tenantId);
    const propia = sucursalDeTienda();
    const [almacenes, conServidor] = await Promise.all([
      this.prisma.almacen.findMany({
        where: { activo: true, tipo: { not: 'VEHICULO' }, ...(ids && { id: { in: ids } }), ...(propia && { sucursalId: propia }) },
        orderBy: { id: 'asc' },
        select: { id: true, nombre: true, sucursalId: true, sucursal: { select: { nombre: true } } },
      }),
      this.sucursalesConServidor(),
    ]);
    return almacenes.map((a) => ({
      id: a.id,
      nombre: a.nombre,
      sucursal: a.sucursal.nombre,
      soloLectura: conServidor.has(a.sucursalId),
    }));
  }

  async detalle(productoId: number, tenantId: number | null | undefined) {
    await this.exigirProducto(productoId);
    const almacenes = await this.almacenes(tenantId);
    const [ligas, inventario] = await Promise.all([
      this.prisma.productoProveedor.findMany({ where: { productoId, ...LIGA_VIGENTE }, select: LIGA }),
      this.prisma.inventario.findMany({
        where: { productoId, almacenId: { in: almacenes.map((a) => a.id) } },
        select: MINIMOS,
      }),
    ]);
    return {
      proveedores: proveedores(ligas),
      almacenes: almacenes.map((a) => ({
        almacenId: a.id,
        nombre: a.nombre,
        ...minimos(inventario.find((i) => i.almacenId === a.id)),
        soloLectura: a.soloLectura,
      })),
    };
  }

  /** Liga (o reactiva) al proveedor y cambia sólo lo enviado. */
  async guardarProveedor(productoId: number, proveedorId: number, { costo, preferido }: GuardarProveedorDto) {
    await this.exigirResurtible(productoId);
    const proveedor = await this.prisma.proveedor.findUnique({ where: { id: proveedorId }, select: { estatus: true } });
    if (!proveedor) throw new NotFoundException('Proveedor no encontrado');
    if (proveedor.estatus !== 'ACTIVO') throw new BadRequestException('El proveedor no está activo');

    await this.prisma.$transaction(async (tx) => {
      // Una liga quitada no revive su marca de preferido
      await tx.productoProveedor.updateMany({
        where: { productoId, proveedorId, activo: false },
        data: { esPrincipal: false },
      });
      // Por la llave única: dos guardados a la vez no duplican la liga
      await tx.productoProveedor.upsert({
        where: { productoId_proveedorId: { productoId, proveedorId } },
        create: { productoId, proveedorId, ultimoCosto: costo ?? 0, esPrincipal: preferido ?? false },
        update: {
          activo: true,
          ...(costo !== undefined && { ultimoCosto: costo }),
          ...(preferido !== undefined && { esPrincipal: preferido }),
        },
      });
    });
    return { productoId, proveedorId };
  }

  /** Quitar desactiva la liga; no la borra. */
  async quitarProveedor(productoId: number, proveedorId: number) {
    const { count } = await this.prisma.productoProveedor.updateMany({
      where: { productoId, proveedorId },
      data: { activo: false, esPrincipal: false },
    });
    if (!count) throw new NotFoundException('Ese proveedor no está ligado al producto');
    return { productoId, proveedorId };
  }

  async guardarMinimos(
    productoId: number,
    almacenId: number,
    { puntoReorden, existenciaMaxima }: GuardarMinimosDto,
    tenantId: number | null | undefined,
  ) {
    await this.exigirResurtible(productoId);
    const almacen = await this.exigirAlmacen(almacenId, tenantId);
    // La subida de inventario de la sucursal pisaría lo que se guardara aquí
    if ((await this.sucursalesConServidor()).has(almacen.sucursalId)) {
      throw new BadRequestException('Esta sucursal tiene su propio servidor: aquí sus mínimos sólo se consultan; se capturan en la tienda');
    }
    if (existenciaMaxima > 0 && existenciaMaxima < puntoReorden) {
      throw new BadRequestException('«Llenar hasta» no puede ser menor que «Pedir cuando baje a»');
    }

    await this.prisma.inventario.upsert({
      where: { productoId_almacenId: { productoId, almacenId } },
      create: { productoId, almacenId, puntoReorden, existenciaMaxima },
      update: { puntoReorden, existenciaMaxima },
    });
    return { productoId, almacenId, puntoReorden, existenciaMaxima };
  }

  private async exigirProducto(id: number) {
    const producto = await this.prisma.producto.findUnique({ where: { id }, select: { esCompuesto: true } });
    if (!producto) throw new NotFoundException('Producto no encontrado');
    return producto;
  }

  private async exigirResurtible(id: number) {
    if ((await this.exigirProducto(id)).esCompuesto) {
      throw new BadRequestException('Es un paquete y no tiene existencia propia: captura el resurtido de los productos que lleva');
    }
  }

  private async exigirAlmacen(id: number, tenantId: number | null | undefined) {
    const almacen = await this.prisma.almacen.findUnique({
      where: { id },
      select: { sucursalId: true, activo: true, tipo: true },
    });
    if (!almacen) throw new NotFoundException('Almacén no encontrado');
    const ids = await this.tenantScope.getAlmacenIdsForTenant(tenantId);
    if (ids && !ids.includes(id)) throw new ForbiddenException('No tienes acceso a ese almacén');
    const propia = sucursalDeTienda();
    if (propia && almacen.sucursalId !== propia) {
      throw new BadRequestException('Desde esta tienda sólo se ven y se capturan los mínimos de su propia sucursal');
    }
    if (!almacen.activo || almacen.tipo === 'VEHICULO') {
      throw new BadRequestException('Ese almacén no lleva punto de reorden');
    }
    return almacen;
  }

  /** Las que capturan sus mínimos en su propio servidor; vistas desde una tienda, ninguna. */
  private async sucursalesConServidor(): Promise<Set<number>> {
    if (esTienda()) return new Set();
    const filas = await this.prisma.sucursalSync.findMany({ where: { activo: true }, select: { sucursalId: true } });
    return new Set(filas.map((f) => f.sucursalId));
  }
}

function proveedores(ligas: Prisma.ProductoProveedorGetPayload<{ select: typeof LIGA }>[]) {
  return ordenarLigas(ligas).map((l) => ({
    proveedorId: l.proveedorId,
    razonSocial: l.proveedor.razonSocial,
    preferido: l.esPrincipal,
    costo: Number(l.ultimoCosto ?? 0),
  }));
}

/** Sin renglón de inventario en ese almacén, todo es 0. */
function minimos(inventario?: Prisma.InventarioGetPayload<{ select: typeof MINIMOS }>) {
  return {
    existencia: Number(inventario?.existenciaActual ?? 0),
    puntoReorden: Number(inventario?.puntoReorden ?? 0),
    existenciaMaxima: Number(inventario?.existenciaMaxima ?? 0),
  };
}
