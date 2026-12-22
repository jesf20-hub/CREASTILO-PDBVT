import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { esDia, inicioDelDia, sumarDias } from '../common/utils/fechas';
import { AsignarClientesDto, BasePrecio, GuardarRenglonesDto, ListaPrecioDto, ResolverPreciosDto } from './precios.dto';

type Db = Prisma.TransactionClient | PrismaService;

/** Campo del producto por cada base de precio. */
const CAMPO_BASE: Record<BasePrecio, 'precioMenudeo' | 'precioMayoreo' | 'precioDistribuidor'> = {
  MENUDEO: 'precioMenudeo',
  MAYOREO: 'precioMayoreo',
  DISTRIBUIDOR: 'precioDistribuidor',
};

/** Precios del producto que se siguen en el historial. */
const CAMPOS_PRODUCTO = [
  ['precioCompra', 'COMPRA'],
  ['precioMenudeo', 'MENUDEO'],
  ['precioMayoreo', 'MAYOREO'],
  ['precioDistribuidor', 'DISTRIBUIDOR'],
] as const;

export interface PrecioResuelto {
  productoId: number;
  cantidad: number;
  precio: number;
  /** De dónde salió: LISTA (renglón de la lista), BASE (precio del producto). */
  origen: 'LISTA' | 'BASE';
  lista: string | null;
  base: BasePrecio;
  cantidadMinima: number | null;
}

const r4 = (n: number) => Math.round(n * 10000) / 10000;

/**
 * Listas de precios e historial de precios (ADR-014), como el PricingService del CRM:
 * el cliente tiene una lista; de ella aplica el renglón con la mayor cantidad mínima que
 * alcance la cantidad; sin renglón, el precio base de la lista; sin lista, el precio base
 * por omisión (menudeo en la caja).
 */
@Injectable()
export class PreciosService {
  constructor(private prisma: PrismaService) {}

  /** El renglón que aplica: el de mayor cantidad mínima que no pase de `cantidad`. */
  static elegirRenglon<T extends { cantidadMinima: number }>(renglones: T[], cantidad: number): T | null {
    let mejor: T | null = null;
    for (const r of renglones) {
      if (r.cantidadMinima <= cantidad + 1e-9 && (!mejor || r.cantidadMinima > mejor.cantidadMinima)) mejor = r;
    }
    return mejor;
  }

  // ───────────── precio de venta ─────────────

  async resolver(dto: ResolverPreciosDto): Promise<PrecioResuelto[]> {
    const ids = [...new Set(dto.items.map((i) => i.productoId))];
    const productos = await this.prisma.producto.findMany({
      where: { id: { in: ids } },
      select: { id: true, precioMenudeo: true, precioMayoreo: true, precioDistribuidor: true },
    });
    const porId = new Map(productos.map((p) => [p.id, p]));

    let lista: { id: number; nombre: string; base: string } | null = null;
    if (dto.clienteId) {
      const cliente = await this.prisma.cliente.findUnique({
        where: { id: dto.clienteId },
        select: { listaPrecio: { select: { id: true, nombre: true, base: true, activa: true } } },
      });
      if (!cliente) throw new NotFoundException('Cliente no encontrado');
      if (cliente.listaPrecio?.activa) lista = cliente.listaPrecio;
    }
    const renglones = lista
      ? await this.prisma.listaPrecioItem.findMany({ where: { listaId: lista.id, productoId: { in: ids } } })
      : [];

    const base = ((lista?.base as BasePrecio) || dto.basePorOmision || 'MENUDEO') as BasePrecio;
    return dto.items.map((item) => {
      const producto = porId.get(item.productoId);
      if (!producto) throw new NotFoundException(`Producto ${item.productoId} no encontrado`);
      const cantidad = item.cantidad ?? 1;
      const propios = renglones
        .filter((r) => r.productoId === item.productoId)
        .map((r) => ({ cantidadMinima: Number(r.cantidadMinima), precio: Number(r.precio) }));
      const renglon = PreciosService.elegirRenglon(propios, cantidad);
      if (renglon) {
        return { productoId: item.productoId, cantidad, precio: r4(renglon.precio), origen: 'LISTA', lista: lista!.nombre, base, cantidadMinima: renglon.cantidadMinima };
      }
      // Un precio base en 0 significa "no capturado": cae a menudeo.
      const precioBase = Number(producto[CAMPO_BASE[base]]) || Number(producto.precioMenudeo) || 0;
      return { productoId: item.productoId, cantidad, precio: r4(precioBase), origen: 'BASE', lista: lista?.nombre ?? null, base, cantidadMinima: null };
    });
  }

  // ───────────── listas ─────────────

  async listas() {
    return this.prisma.listaPrecio.findMany({
      orderBy: [{ activa: 'desc' }, { nombre: 'asc' }],
      include: { _count: { select: { items: true, clientes: true } } },
    });
  }

  async lista(id: number) {
    const lista = await this.prisma.listaPrecio.findUnique({
      where: { id },
      include: {
        items: {
          orderBy: [{ producto: { descripcionCorta: 'asc' } }, { cantidadMinima: 'asc' }],
          include: {
            producto: {
              select: { id: true, codigoInterno: true, descripcionCorta: true, precioCompra: true, precioMenudeo: true, precioMayoreo: true, precioDistribuidor: true },
            },
          },
        },
        clientes: { select: { id: true, codigo: true, nombreComercial: true, razonSocial: true }, orderBy: { codigo: 'asc' } },
      },
    });
    if (!lista) throw new NotFoundException('Lista no encontrada');
    return {
      ...lista,
      items: lista.items.map((i) => ({ ...i, bajoCosto: Number(i.precio) < Number(i.producto.precioCompra) })),
    };
  }

  async crearLista(dto: ListaPrecioDto) {
    return this.unico(() => this.prisma.listaPrecio.create({
      data: { nombre: dto.nombre.trim(), descripcion: dto.descripcion?.trim() || null, base: dto.base ?? 'MENUDEO', activa: dto.activa ?? true },
    }));
  }

  async actualizarLista(id: number, dto: ListaPrecioDto) {
    await this.existe(id);
    return this.unico(() => this.prisma.listaPrecio.update({
      where: { id },
      data: { nombre: dto.nombre.trim(), descripcion: dto.descripcion?.trim() || null, base: dto.base, activa: dto.activa },
    }));
  }

  async borrarLista(id: number) {
    const lista = await this.prisma.listaPrecio.findUnique({ where: { id }, include: { _count: { select: { clientes: true } } } });
    if (!lista) throw new NotFoundException('Lista no encontrada');
    if (lista._count.clientes) {
      throw new BadRequestException(`La lista tiene ${lista._count.clientes} cliente(s). Quítalos o desactívala en lugar de borrarla.`);
    }
    await this.prisma.listaPrecio.delete({ where: { id } });
    return { borrada: true };
  }

  /** Agrega o cambia renglones. Cada precio que cambia queda en el historial. */
  async guardarRenglones(listaId: number, dto: GuardarRenglonesDto, usuarioId: number) {
    await this.existe(listaId);
    const ids = [...new Set(dto.renglones.map((r) => r.productoId))];
    const existentes = await this.prisma.producto.count({ where: { id: { in: ids } } });
    if (existentes !== ids.length) throw new BadRequestException('Algún producto no existe');
    const claves = new Set<string>();
    for (const r of dto.renglones) {
      const k = `${r.productoId}:${r.cantidadMinima ?? 1}`;
      if (claves.has(k)) throw new BadRequestException('Hay renglones repetidos (mismo producto y cantidad mínima)');
      claves.add(k);
    }

    return this.prisma.$transaction(async (tx) => {
      let cambiados = 0;
      for (const r of dto.renglones) {
        const cantidadMinima = r.cantidadMinima ?? 1;
        const actual = await tx.listaPrecioItem.findUnique({
          where: { listaId_productoId_cantidadMinima: { listaId, productoId: r.productoId, cantidadMinima } },
        });
        if (actual && Math.abs(Number(actual.precio) - r.precio) < 0.00005) continue;
        if (actual) await tx.listaPrecioItem.update({ where: { id: actual.id }, data: { precio: r.precio } });
        else await tx.listaPrecioItem.create({ data: { listaId, productoId: r.productoId, cantidadMinima, precio: r.precio } });
        await tx.cambioPrecio.create({
          data: {
            productoId: r.productoId, campo: 'LISTA', listaId, cantidadMinima,
            precioAnterior: actual ? actual.precio : null, precioNuevo: r.precio, motivo: dto.motivo?.trim() || null, usuarioId,
          },
        });
        cambiados++;
      }
      return { cambiados, sinCambio: dto.renglones.length - cambiados };
    });
  }

  async borrarRenglon(listaId: number, renglonId: number, usuarioId: number) {
    const r = await this.prisma.listaPrecioItem.findUnique({ where: { id: renglonId } });
    if (!r || r.listaId !== listaId) throw new NotFoundException('Renglón no encontrado');
    await this.prisma.$transaction([
      this.prisma.listaPrecioItem.delete({ where: { id: renglonId } }),
      this.prisma.cambioPrecio.create({
        data: { productoId: r.productoId, campo: 'LISTA', listaId, cantidadMinima: r.cantidadMinima, precioAnterior: r.precio, precioNuevo: null, usuarioId },
      }),
    ]);
    return { borrado: true };
  }

  /** Deja en esta lista exactamente a estos clientes (los que salen quedan sin lista). */
  async asignarClientes(listaId: number, dto: AsignarClientesDto) {
    await this.existe(listaId);
    const ids = [...new Set(dto.clienteIds)];
    return this.prisma.$transaction(async (tx) => {
      await tx.cliente.updateMany({ where: { listaPrecioId: listaId, id: { notIn: ids } }, data: { listaPrecioId: null } });
      const r = ids.length ? await tx.cliente.updateMany({ where: { id: { in: ids } }, data: { listaPrecioId: listaId } }) : { count: 0 };
      return { asignados: r.count };
    });
  }

  // ───────────── historial ─────────────

  async historial(query: { productoId?: string; listaId?: string; campo?: string; desde?: string; hasta?: string; page?: string; limit?: string }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(Math.max(1, Number(query.limit) || 50), 200);
    const where: Prisma.CambioPrecioWhereInput = {};
    if (query.productoId) where.productoId = Number(query.productoId);
    if (query.listaId) where.listaId = Number(query.listaId);
    if (query.campo) where.campo = query.campo;
    const fecha: Prisma.DateTimeFilter = {};
    if (esDia(query.desde)) fecha.gte = inicioDelDia(query.desde);
    if (esDia(query.hasta)) fecha.lt = inicioDelDia(sumarDias(query.hasta, 1));
    if (fecha.gte || fecha.lt) where.createdAt = fecha;

    const [data, total] = await Promise.all([
      this.prisma.cambioPrecio.findMany({
        where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit,
        include: {
          producto: { select: { codigoInterno: true, descripcionCorta: true } },
          lista: { select: { nombre: true } },
          usuario: { select: { nombre: true, apellidos: true } },
        },
      }),
      this.prisma.cambioPrecio.count({ where }),
    ]);
    return {
      data: data.map((c) => {
        const antes = c.precioAnterior != null ? Number(c.precioAnterior) : null;
        const despues = c.precioNuevo != null ? Number(c.precioNuevo) : null;
        return {
          ...c,
          diferencia: antes != null && despues != null ? r4(despues - antes) : null,
          porcentaje: antes && despues != null ? Math.round(((despues - antes) / antes) * 1000) / 10 : null,
        };
      }),
      total, page, limit, totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Anota en el historial los precios del producto que cambiaron. `antes` null = alta.
   * Lo llaman productos (alta, edición, importación) y los precios masivos.
   */
  async registrarCambiosProducto(
    db: Db,
    productoId: number,
    antes: Partial<Record<(typeof CAMPOS_PRODUCTO)[number][0], unknown>> | null,
    despues: Partial<Record<(typeof CAMPOS_PRODUCTO)[number][0], unknown>>,
    usuarioId?: number | null,
    motivo?: string,
  ) {
    const filas: Prisma.CambioPrecioCreateManyInput[] = [];
    for (const [campo, nombre] of CAMPOS_PRODUCTO) {
      if (despues[campo] === undefined || despues[campo] === null) continue;
      const nuevo = Number(despues[campo]);
      const viejo = antes && antes[campo] != null ? Number(antes[campo]) : null;
      if (viejo !== null && Math.abs(viejo - nuevo) < 0.00005) continue;
      if (viejo === null && nuevo === 0) continue;
      filas.push({ productoId, campo: nombre, precioAnterior: viejo, precioNuevo: nuevo, motivo: motivo ?? null, usuarioId: usuarioId ?? null });
    }
    if (filas.length) await db.cambioPrecio.createMany({ data: filas });
    return filas.length;
  }

  // ───────────── auxiliares ─────────────

  private async existe(id: number) {
    const l = await this.prisma.listaPrecio.findUnique({ where: { id }, select: { id: true } });
    if (!l) throw new NotFoundException('Lista no encontrada');
  }

  private async unico<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('Ya existe una lista con ese nombre');
      throw e;
    }
  }
}
