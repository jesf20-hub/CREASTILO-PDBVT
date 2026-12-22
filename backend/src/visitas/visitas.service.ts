import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { hoyNegocio } from '../common/services/inventario-lotes.service';
import { resolverMotivo } from '../motivos/resolver-motivo';
import { CarteraClienteDto, VisitaSinVentaDto } from './visitas.dto';

const NOMBRES: Record<string, number> = { lun: 1, mar: 2, mie: 3, jue: 4, vie: 5, sab: 6, dom: 7 };

/**
 * Días de visita guardados en `clientes.dia_visita`. Acepta el formato nuevo
 * ("1,3,5", ISO: 1 = lunes) y el texto que ya había ("Lunes", "lun y jue").
 */
export function diasDeVisita(texto?: string | null): number[] {
  if (!texto) return [];
  const dias = new Set<number>();
  for (const parte of texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/)) {
    if (/^[1-7]$/.test(parte)) dias.add(Number(parte));
    else if (parte.length >= 3 && NOMBRES[parte.slice(0, 3)]) dias.add(NOMBRES[parte.slice(0, 3)]);
  }
  return [...dias].sort();
}

/** Día ISO (1 = lunes … 7 = domingo) de una fecha AAAA-MM-DD. */
export function diaIso(fecha: string): number {
  const d = new Date(`${fecha}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

const aFecha = (f: string) => new Date(`${f.slice(0, 10)}T00:00:00Z`);

/**
 * Visitas del vendedor (Fase 2, del CRM Abarrotera): la agenda del día con los
 * clientes de su cartera que tocan ese día, la visita sin venta con su motivo
 * y el reporte de efectividad (visitas que terminaron en pedido).
 */
@Injectable()
export class VisitasService {
  constructor(private prisma: PrismaService) {}

  /** Clientes que el vendedor visita esa fecha, en orden de ruta, con lo que pasó en cada uno. */
  async agenda(vendedorId: number, fecha = hoyNegocio()) {
    const dia = diaIso(fecha);
    const clientes = (await this.cartera(vendedorId)).filter((c) => c.dias.includes(dia));
    const visitas = await this.prisma.visita.findMany({
      where: { vendedorId, fecha: aFecha(fecha) },
      include: { pedido: { select: { id: true, folio: true, total: true } } },
    });
    const motivos = await this.motivosDe(visitas);
    return {
      fecha,
      dia,
      clientes: clientes.map((c) => {
        const v = visitas.find((x) => x.clienteId === c.id);
        return { ...c, visita: v ? { ...v, motivo: motivos.get(v.motivoId ?? 0) ?? null } : null };
      }),
      // Visitas a clientes que no tocaban ese día (también cuentan).
      fueraDeRuta: visitas.filter((v) => !clientes.some((c) => c.id === v.clienteId)).length,
    };
  }

  /** Clientes asignados al vendedor (o sin vendedor, con `sinAsignar`), con sus días ya leídos. */
  async cartera(vendedorId?: number | null, sinAsignar = false) {
    const where: Prisma.ClienteWhereInput = { estatus: 'ACTIVO' };
    if (sinAsignar) where.vendedorId = null;
    else if (vendedorId) where.vendedorId = vendedorId;
    else where.vendedorId = { not: null };
    const clientes = await this.prisma.cliente.findMany({
      where,
      select: {
        id: true, codigo: true, razonSocial: true, nombreComercial: true, direccion: true, colonia: true,
        contactoTelefono: true, latitud: true, longitud: true, diaVisita: true, ordenVisita: true, vendedorId: true,
      },
      orderBy: [{ ordenVisita: { sort: 'asc', nulls: 'last' } }, { nombreComercial: 'asc' }, { razonSocial: 'asc' }],
      take: sinAsignar ? 200 : undefined,
    });
    return clientes.map((c) => ({ ...c, dias: diasDeVisita(c.diaVisita) }));
  }

  async asignarCartera(clienteId: number, dto: CarteraClienteDto) {
    const cliente = await this.prisma.cliente.findUnique({ where: { id: clienteId } });
    if (!cliente) throw new NotFoundException('Cliente no encontrado');
    const data: Prisma.ClienteUncheckedUpdateInput = {};
    if (dto.vendedorId !== undefined) {
      if (dto.vendedorId !== null && !(await this.prisma.usuario.findUnique({ where: { id: dto.vendedorId } }))) {
        throw new BadRequestException('Vendedor no encontrado');
      }
      data.vendedorId = dto.vendedorId;
    }
    if (dto.dias !== undefined) data.diaVisita = [...new Set(dto.dias)].sort().join(',') || null;
    if (dto.ordenVisita !== undefined) data.ordenVisita = dto.ordenVisita;
    const c = await this.prisma.cliente.update({ where: { id: clienteId }, data });
    return { ...c, dias: diasDeVisita(c.diaVisita) };
  }

  /** Visita sin venta: el cliente no compró, con el motivo. */
  async sinVenta(dto: VisitaSinVentaDto, userId: number) {
    const vendedorId = dto.vendedorId ?? userId;
    const fecha = aFecha(dto.fecha ?? hoyNegocio());
    const motivo = await resolverMotivo(this.prisma, 'VISITA', dto.motivoId, null);
    const cliente = await this.prisma.cliente.findUnique({ where: { id: dto.clienteId } });
    if (!cliente) throw new NotFoundException('Cliente no encontrado');
    const previa = await this.prisma.visita.findUnique({
      where: { clienteId_vendedorId_fecha: { clienteId: dto.clienteId, vendedorId, fecha } },
    });
    if (previa?.pedidoId) throw new BadRequestException('Esta visita ya terminó en pedido');
    const data = {
      motivoId: motivo.id, notas: dto.notas?.trim() || null,
      latitud: dto.latitud ?? null, longitud: dto.longitud ?? null,
    };
    return this.prisma.visita.upsert({
      where: { clienteId_vendedorId_fecha: { clienteId: dto.clienteId, vendedorId, fecha } },
      create: { clienteId: dto.clienteId, vendedorId, fecha, ...data },
      update: data,
    });
  }

  /** Lo llama Pedidos al levantar un pedido: la visita de hoy terminó en venta. */
  async registrarPedido(db: Prisma.TransactionClient, clienteId: number, vendedorId: number, pedidoId: number) {
    const fecha = aFecha(hoyNegocio());
    await db.visita.upsert({
      where: { clienteId_vendedorId_fecha: { clienteId, vendedorId, fecha } },
      create: { clienteId, vendedorId, fecha, pedidoId },
      update: { pedidoId, motivoId: null },
    });
  }

  async findAll(query: { vendedorId?: string; desde?: string; hasta?: string; page?: string | number; limit?: string | number }) {
    const page = Number(query.page) || 1;
    const limit = Math.min(Number(query.limit) || 50, 200);
    const where = this.filtro(query);
    const [data, total] = await Promise.all([
      this.prisma.visita.findMany({
        where,
        orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          cliente: { select: { id: true, codigo: true, razonSocial: true, nombreComercial: true } },
          vendedor: { select: { id: true, nombre: true, apellidos: true } },
          pedido: { select: { id: true, folio: true, total: true } },
        },
      }),
      this.prisma.visita.count({ where }),
    ]);
    const motivos = await this.motivosDe(data);
    return {
      data: data.map((v) => ({ ...v, motivo: motivos.get(v.motivoId ?? 0) ?? null })),
      total, page, limit, totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Planeadas contra hechas: una visita planeada es un cliente de la cartera que
   * tocaba ese día. Efectividad = visitas con pedido / visitas; cobertura =
   * visitas / planeadas.
   */
  async resumen(query: { vendedorId?: string; desde?: string; hasta?: string }) {
    const hasta = query.hasta || hoyNegocio();
    const desde = query.desde || hasta;
    if (desde > hasta) throw new BadRequestException('La fecha inicial es posterior a la final');
    const vendedorId = query.vendedorId ? Number(query.vendedorId) : null;

    const cartera = await this.cartera(vendedorId);
    let planeadas = 0;
    for (let d = aFecha(desde); d <= aFecha(hasta); d = new Date(d.getTime() + 86400000)) {
      const dia = diaIso(d.toISOString().slice(0, 10));
      planeadas += cartera.filter((c) => c.dias.includes(dia)).length;
    }

    const visitas = await this.prisma.visita.findMany({ where: this.filtro({ vendedorId: query.vendedorId, desde, hasta }) });
    const conPedido = visitas.filter((v) => v.pedidoId).length;
    const sinVenta = visitas.length - conPedido;
    const motivos = await this.motivosDe(visitas);
    const porMotivo = new Map<string, number>();
    for (const v of visitas) {
      if (v.pedidoId) continue;
      const m = motivos.get(v.motivoId ?? 0) ?? 'Sin motivo';
      porMotivo.set(m, (porMotivo.get(m) ?? 0) + 1);
    }
    const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
    return {
      desde, hasta, planeadas,
      visitadas: visitas.length,
      conPedido, sinVenta,
      efectividad: pct(conPedido, visitas.length),
      cobertura: pct(Math.min(visitas.length, planeadas), planeadas),
      motivos: [...porMotivo.entries()].map(([motivo, total]) => ({ motivo, total })).sort((a, b) => b.total - a.total),
    };
  }

  private filtro(q: { vendedorId?: string; desde?: string; hasta?: string }): Prisma.VisitaWhereInput {
    const where: Prisma.VisitaWhereInput = {};
    if (q.vendedorId) where.vendedorId = Number(q.vendedorId);
    if (q.desde || q.hasta) {
      where.fecha = {};
      if (q.desde) where.fecha.gte = aFecha(q.desde);
      if (q.hasta) where.fecha.lte = aFecha(q.hasta);
    }
    return where;
  }

  private async motivosDe(visitas: { motivoId: number | null }[]) {
    const ids = [...new Set(visitas.map((v) => v.motivoId).filter((x): x is number => !!x))];
    const motivos = ids.length ? await this.prisma.motivo.findMany({ where: { id: { in: ids } } }) : [];
    return new Map(motivos.map((m) => [m.id, m.descripcion]));
  }
}
