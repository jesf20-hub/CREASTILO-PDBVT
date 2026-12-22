import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { InventarioLotesService, siguienteFolio } from '../common/services/inventario-lotes.service';
import { VentaEngineService } from '../sales/venta-engine.service';
import { CreateSaleDto } from '../sales/dto/sale.dto';
import { resolverMotivo } from '../motivos/resolver-motivo';
import { CancelarRutaDto, CerrarRutaDto, EntregarParadaDto, NoEntregadoDto, PlanRutaDto } from './rutas.dto';
import { motivoDeFaltante, registrarMerma } from '../mermas/mermas.service';

type Tx = Prisma.TransactionClient;

export const RUTAS_ABIERTAS = ['PLANEADA', 'CARGADA', 'EN_RUTA'];
const EPS = 0.0005;
const TX = { timeout: 30000 };

/** Lo que falta por mandar de una línea del pedido: ni entregado ni en una camioneta. */
export const pendienteLinea = (d: { cantidad: unknown; cantidadEntregada: unknown; cantidadEnTransito: unknown }) =>
  Number(d.cantidad) - Number(d.cantidadEntregada) - Number(d.cantidadEnTransito);

/** Estatus del pedido según lo entregado (cuando ya nada va en camino). */
export function estatusPorEntrega(detalles: { cantidad: unknown; cantidadEntregada: unknown }[]): string {
  const entregado = detalles.reduce((s, d) => s + Number(d.cantidadEntregada), 0);
  if (entregado <= EPS) return 'PENDIENTE';
  return detalles.every((d) => Number(d.cantidadEntregada) + EPS >= Number(d.cantidad)) ? 'ENTREGADO' : 'ENTREGADO_PARCIAL';
}

/**
 * Rutas de reparto (Fase 2, del CRM Abarrotera).
 *
 * La camioneta es un almacén de tipo VEHICULO. Cargar la ruta pasa la mercancía
 * de los pedidos de la bodega a la camioneta (con sus lotes); entregar en cada
 * parada es una venta desde la camioneta, así que solo se cobra y factura lo que
 * de verdad se entregó; cerrar la ruta regresa a la bodega todo lo que sobró.
 */
@Injectable()
export class RutasService {
  constructor(
    private prisma: PrismaService,
    private tenantScope: TenantScopeService,
    private lotes: InventarioLotesService,
    private ventaEngine: VentaEngineService,
  ) {}

  async findAll(query: { estatus?: string; fecha?: string; page?: string | number; limit?: string | number }, tenantId?: number | null) {
    const page = Number(query.page) || 1;
    const limit = Math.min(Number(query.limit) || 20, 100);
    const where: Prisma.RutaWhereInput = {};
    if (query.estatus) where.estatus = query.estatus;
    if (query.fecha) where.fecha = new Date(`${query.fecha}T00:00:00Z`);
    this.tenantScope.applyScope(where, await this.tenantScope.getSucursalIdsForTenant(tenantId));

    const [data, total] = await Promise.all([
      this.prisma.ruta.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
        include: {
          vehiculo: { select: { id: true, codigo: true, nombre: true } },
          origen: { select: { id: true, codigo: true, nombre: true } },
          chofer: { select: { id: true, nombre: true, apellidos: true } },
          paradas: { select: { estatus: true } },
        },
      }),
      this.prisma.ruta.count({ where }),
    ]);
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: number, tenantId?: number | null) {
    const ruta = await this.prisma.ruta.findUnique({
      where: { id },
      include: {
        vehiculo: { select: { id: true, codigo: true, nombre: true } },
        origen: { select: { id: true, codigo: true, nombre: true } },
        chofer: { select: { id: true, nombre: true, apellidos: true } },
        paradas: {
          orderBy: { secuencia: 'asc' },
          include: {
            cliente: { select: { id: true, codigo: true, razonSocial: true, nombreComercial: true, direccion: true, colonia: true, contactoTelefono: true, limiteCredito: true, saldoActual: true } },
            pedido: {
              include: { detalles: { include: { producto: { select: { id: true, codigoInterno: true, descripcionCorta: true } } } } },
            },
          },
        },
      },
    });
    if (!ruta) throw new NotFoundException('Ruta no encontrada');
    await this.asegurarAlcance(ruta.sucursalId, tenantId);

    const aBordo = await this.prisma.inventario.findMany({
      where: { almacenId: ruta.vehiculoAlmacenId, existenciaActual: { gt: 0 } },
      include: { producto: { select: { id: true, codigoInterno: true, descripcionCorta: true } } },
      orderBy: { productoId: 'asc' },
    });
    return { ...ruta, aBordo };
  }

  /** Camionetas (almacenes tipo VEHICULO) y si están ocupadas en una ruta abierta. */
  async vehiculos(tenantId?: number | null) {
    const where: Prisma.AlmacenWhereInput = { tipo: 'VEHICULO', activo: true };
    this.tenantScope.applyScope(where, await this.tenantScope.getSucursalIdsForTenant(tenantId));
    const vehiculos = await this.prisma.almacen.findMany({ where, orderBy: { nombre: 'asc' } });
    const ocupadas = await this.prisma.ruta.findMany({
      where: { estatus: { in: RUTAS_ABIERTAS }, vehiculoAlmacenId: { in: vehiculos.map((v) => v.id) } },
      select: { id: true, folio: true, vehiculoAlmacenId: true },
    });
    return vehiculos.map((v) => ({ ...v, rutaAbierta: ocupadas.find((r) => r.vehiculoAlmacenId === v.id) ?? null }));
  }

  /** Pedidos que se pueden subir a una ruta que sale de esa bodega. */
  async pedidosDisponibles(origenAlmacenId: number, exceptoRutaId?: number, db: Tx | PrismaService = this.prisma) {
    const origen = await db.almacen.findUnique({ where: { id: origenAlmacenId } });
    if (!origen) throw new NotFoundException('Bodega no encontrada');
    const pedidos = await db.pedido.findMany({
      where: {
        estatus: { in: ['PENDIENTE', 'ENTREGADO_PARCIAL'] },
        sucursalId: origen.sucursalId,
        paradas: { none: { ruta: { estatus: { in: RUTAS_ABIERTAS }, ...(exceptoRutaId ? { id: { not: exceptoRutaId } } : {}) } } },
      },
      include: {
        cliente: { select: { id: true, codigo: true, razonSocial: true, nombreComercial: true, direccion: true, ordenVisita: true } },
        detalles: { include: { producto: { select: { id: true, descripcionCorta: true } } } },
      },
      orderBy: [{ fechaEntrega: 'asc' }, { id: 'asc' }],
    });
    return pedidos.filter((p) => p.detalles.some((d) => pendienteLinea(d) > EPS));
  }

  async plan(dto: PlanRutaDto, userId: number, tenantId?: number | null) {
    return this.prisma.$transaction(async (tx) => {
      const { vehiculo, origen, pedidos } = await this.validarPlan(tx, dto, tenantId);
      const ruta = await tx.ruta.create({
        data: {
          folio: await siguienteFolio(tx.ruta, 'RT'),
          nombre: dto.nombre?.trim() || this.nombrePorOmision(vehiculo.nombre, dto.fecha),
          fecha: new Date(`${dto.fecha.slice(0, 10)}T00:00:00Z`),
          sucursalId: origen.sucursalId,
          vehiculoAlmacenId: vehiculo.id,
          origenAlmacenId: origen.id,
          choferId: dto.choferId ?? null,
          notas: dto.notas,
          creadoPorId: userId,
          paradas: { create: pedidos.map((p, i) => ({ pedidoId: p.id, clienteId: p.clienteId, secuencia: i + 1 })) },
        },
      });
      return ruta;
    }, TX);
  }

  /** Solo una ruta PLANEADA se puede cambiar: ya cargada, solo se entrega o se cierra. */
  async replan(id: number, dto: PlanRutaDto, tenantId?: number | null) {
    return this.prisma.$transaction(async (tx) => {
      const ruta = await this.obtener(tx, id, tenantId);
      if (ruta.estatus !== 'PLANEADA') throw new BadRequestException('Solo se puede modificar una ruta planeada; esta ya se cargó o terminó');
      const { vehiculo, origen, pedidos } = await this.validarPlan(tx, dto, tenantId, id);
      await tx.rutaParada.deleteMany({ where: { rutaId: id } });
      return tx.ruta.update({
        where: { id },
        data: {
          nombre: dto.nombre?.trim() || this.nombrePorOmision(vehiculo.nombre, dto.fecha),
          fecha: new Date(`${dto.fecha.slice(0, 10)}T00:00:00Z`),
          sucursalId: origen.sucursalId,
          vehiculoAlmacenId: vehiculo.id,
          origenAlmacenId: origen.id,
          choferId: dto.choferId ?? null,
          notas: dto.notas,
          paradas: { create: pedidos.map((p, i) => ({ pedidoId: p.id, clienteId: p.clienteId, secuencia: i + 1 })) },
        },
      });
    }, TX);
  }

  /** Sube a la camioneta lo pendiente de cada pedido; lo que no haya en bodega queda pendiente. */
  async cargar(id: number, userId: number, tenantId?: number | null) {
    await this.prisma.$transaction(async (tx) => {
      const ruta = await this.obtener(tx, id, tenantId);
      if (ruta.estatus === 'CANCELADA') throw new BadRequestException('Esta ruta está cancelada');
      if (ruta.estatus !== 'PLANEADA') throw new BadRequestException('Esta ruta ya se cargó');
      const paradas = await tx.rutaParada.findMany({
        where: { rutaId: id },
        orderBy: { secuencia: 'asc' },
        include: { pedido: { include: { detalles: true } } },
      });
      if (!paradas.length) throw new BadRequestException('La ruta no tiene paradas');

      let algo = false;
      for (const parada of paradas) {
        let cargadoPedido = 0;
        for (const d of parada.pedido.detalles) {
          const falta = pendienteLinea(d);
          if (falta <= EPS) continue;
          const porciones = await this.lotes.traspasar(tx, {
            productoId: d.productoId,
            origenId: ruta.origenAlmacenId,
            destinoId: ruta.vehiculoAlmacenId,
            cantidad: falta,
            parcial: true,
            referenciaTipo: 'RUTA',
            referenciaId: ruta.id,
            usuarioId: userId,
            observaciones: `Carga de ruta ${ruta.folio} (pedido ${parada.pedido.folio})`,
          });
          const cargado = porciones.reduce((s, p) => s + p.cantidad, 0);
          if (cargado <= EPS) continue;
          await tx.pedidoDetalle.update({ where: { id: d.id }, data: { cantidadEnTransito: { increment: cargado } } });
          cargadoPedido += cargado;
        }
        if (cargadoPedido > EPS) {
          algo = true;
          await tx.pedido.update({ where: { id: parada.pedidoId }, data: { estatus: 'EN_RUTA' } });
        }
      }
      if (!algo) throw new BadRequestException('No hay existencia en la bodega para cargar esta ruta');
      await tx.ruta.update({ where: { id }, data: { estatus: 'CARGADA', cargadaAt: new Date() } });
    }, TX);
    return this.findOne(id, tenantId);
  }

  /**
   * Entrega en la puerta del cliente: se vende desde la camioneta lo que el
   * cliente recibe (con PEPS, margen y crédito del motor de ventas).
   */
  async entregar(rutaId: number, paradaId: number, dto: EntregarParadaDto, userId: number, tenantId?: number | null) {
    return this.prisma.$transaction(async (tx) => {
      const ruta = await this.obtener(tx, rutaId, tenantId);
      this.enCamino(ruta.estatus);
      const parada = await tx.rutaParada.findFirst({
        where: { id: paradaId, rutaId },
        include: { pedido: { include: { detalles: { include: { producto: { select: { descripcionCorta: true } } } } } } },
      });
      if (!parada) throw new NotFoundException('Parada no encontrada');
      if (parada.estatus !== 'PENDIENTE') throw new BadRequestException('Esta parada ya se atendió');

      const pedidas = dto.items ? new Map(dto.items.map((i) => [i.pedidoDetalleId, i.cantidad])) : null;
      const lineas: { id: number; productoId: number; cantidad: number; precio: number }[] = [];
      let esperado = 0;
      for (const d of parada.pedido.detalles) {
        const enCamioneta = Number(d.cantidadEnTransito);
        if (enCamioneta <= EPS) continue;
        esperado += enCamioneta;
        const cantidad = pedidas ? pedidas.get(d.id) ?? 0 : enCamioneta;
        if (cantidad > enCamioneta + EPS) {
          throw new BadRequestException(`${d.producto.descripcionCorta}: en la camioneta solo van ${enCamioneta} para este pedido`);
        }
        if (cantidad > EPS) lineas.push({ id: d.id, productoId: d.productoId, cantidad, precio: Number(d.precioUnitario) });
      }
      if (pedidas) {
        const ajenas = [...pedidas.keys()].filter((k) => !parada.pedido.detalles.some((d) => d.id === k));
        if (ajenas.length) throw new BadRequestException('Hay productos que no son de este pedido');
      }
      if (!lineas.length) throw new BadRequestException('No hay nada que entregar; si el cliente no recibió, márcala como no entregada');

      const venta = await this.ventaEngine.registrar(
        {
          sucursalId: ruta.sucursalId,
          clienteId: parada.pedido.clienteId,
          tipoVenta: dto.tipoVenta,
          items: lineas.map((l) => ({ productoId: l.productoId, cantidad: l.cantidad, precioUnitario: l.precio, descuento: 0 })),
          pagos: dto.pagos ?? [],
          pinSupervisor: dto.pinSupervisor,
        } as CreateSaleDto,
        userId,
        await siguienteFolio(tx.venta, 'VT'),
        { almacenId: ruta.vehiculoAlmacenId, tx },
      );

      for (const l of lineas) {
        await tx.pedidoDetalle.update({
          where: { id: l.id },
          data: { cantidadEnTransito: { decrement: l.cantidad }, cantidadEntregada: { increment: l.cantidad } },
        });
      }
      const entregado = lineas.reduce((s, l) => s + l.cantidad, 0);
      const actualizada = await tx.rutaParada.update({
        where: { id: paradaId },
        data: {
          estatus: entregado + EPS >= esperado ? 'ENTREGADO' : 'ENTREGADO_PARCIAL',
          ventaId: venta.id,
          entregadoAt: new Date(),
          recibio: dto.recibio?.trim() || null,
          notas: dto.notas?.trim() || null,
        },
      });

      const detalles = await tx.pedidoDetalle.findMany({ where: { pedidoId: parada.pedidoId } });
      await tx.pedido.update({
        where: { id: parada.pedidoId },
        data: { ventaId: venta.id, ...(estatusPorEntrega(detalles) === 'ENTREGADO' ? { estatus: 'ENTREGADO' } : {}) },
      });
      if (ruta.estatus === 'CARGADA') await tx.ruta.update({ where: { id: rutaId }, data: { estatus: 'EN_RUTA' } });

      return { parada: actualizada, venta: { id: venta.id, folio: venta.folio, total: venta.total, cambio: venta.cambio } };
    }, TX);
  }

  /** El cliente no recibió (cerrado, rechazó): nada baja de la camioneta, regresa al cerrar. */
  async noEntregado(rutaId: number, paradaId: number, dto: NoEntregadoDto, tenantId?: number | null) {
    return this.prisma.$transaction(async (tx) => {
      const ruta = await this.obtener(tx, rutaId, tenantId);
      this.enCamino(ruta.estatus);
      const parada = await tx.rutaParada.findFirst({ where: { id: paradaId, rutaId } });
      if (!parada) throw new NotFoundException('Parada no encontrada');
      if (parada.estatus !== 'PENDIENTE') throw new BadRequestException('Esta parada ya se atendió');
      const motivo = await resolverMotivo(tx, 'NO_ENTREGA', dto.motivoId, dto.motivo);
      if (ruta.estatus === 'CARGADA') await tx.ruta.update({ where: { id: rutaId }, data: { estatus: 'EN_RUTA' } });
      return tx.rutaParada.update({
        where: { id: paradaId },
        data: { estatus: 'NO_ENTREGADO', motivoId: motivo.id, notas: motivo.texto, entregadoAt: new Date() },
      });
    }, TX);
  }

  /** Fin del día: lo que quedó en la camioneta regresa a la bodega. */
  /**
   * Cierra la ruta y regresa a la bodega lo que trae la camioneta. Lo que el chofer no
   * regresó (`faltantes`) sale antes como merma de la camioneta, por PEPS de lo que trae y
   * con motivo "Faltante / robo" si no se elige otro (Fase 5, ADR-015).
   */
  async cerrar(id: number, userId: number, tenantId?: number | null, dto: CerrarRutaDto = {}) {
    await this.prisma.$transaction(async (tx) => {
      const ruta = await this.obtener(tx, id, tenantId);
      if (ruta.estatus === 'CERRADA') throw new BadRequestException('Esta ruta ya está cerrada');
      if (ruta.estatus === 'CANCELADA') throw new BadRequestException('Esta ruta está cancelada');
      if (ruta.estatus === 'PLANEADA') throw new BadRequestException('La ruta no se ha cargado; si ya no sale, cancélala');
      const faltantes = new Map<number, number>();
      for (const f of dto.faltantes ?? []) faltantes.set(f.productoId, (faltantes.get(f.productoId) ?? 0) + Number(f.cantidad));
      if (faltantes.size) {
        const motivoId = await motivoDeFaltante(tx, dto.motivoFaltanteId);
        for (const [productoId, cantidad] of faltantes) {
          const inv = await tx.inventario.findUnique({ where: { productoId_almacenId: { productoId, almacenId: ruta.vehiculoAlmacenId } } });
          const aBordo = Number(inv?.existenciaActual ?? 0);
          if (cantidad > aBordo + 0.0005) throw new BadRequestException(`El faltante del producto ${productoId} (${cantidad}) es mayor que lo que trae la camioneta (${aBordo})`);
          await registrarMerma(tx, this.lotes, {
            productoId, almacenId: ruta.vehiculoAlmacenId, cantidad, motivoId,
            notas: [`No regresó en la ruta ${ruta.folio}`, dto.notas?.trim()].filter(Boolean).join(': '),
            usuarioId: userId, origenTipo: 'RUTA', origenId: ruta.id,
          });
        }
      }
      await this.regresarTodo(tx, ruta, userId, `Regreso de ruta ${ruta.folio}`, 'La ruta se cerró sin atender esta parada');
      await tx.ruta.update({ where: { id }, data: { estatus: 'CERRADA', cerradaAt: new Date() } });
    }, TX);
    return this.findOne(id, tenantId);
  }

  /** Cancela la ruta; si ya se cargó, regresa la mercancía. Las entregas hechas se quedan. */
  async cancelar(id: number, dto: CancelarRutaDto, userId: number, tenantId?: number | null) {
    const motivo = dto.motivo?.trim();
    if (!motivo) throw new BadRequestException('Indica el motivo');
    await this.prisma.$transaction(async (tx) => {
      const ruta = await this.obtener(tx, id, tenantId);
      if (ruta.estatus === 'CANCELADA') throw new BadRequestException('Esta ruta ya está cancelada');
      if (ruta.estatus === 'CERRADA') throw new BadRequestException('Esta ruta ya está cerrada; ya no se puede cancelar');
      await this.regresarTodo(tx, ruta, userId, `Cancelación de ruta ${ruta.folio}: ${motivo}`, `Ruta cancelada: ${motivo}`);
      await tx.ruta.update({
        where: { id },
        data: { estatus: 'CANCELADA', canceladaAt: new Date(), canceladaPorId: userId, motivoCancelacion: motivo },
      });
    }, TX);
    return this.findOne(id, tenantId);
  }

  // ---------------------------------------------------------------------------

  private async regresarTodo(tx: Tx, ruta: { id: number; folio: string; vehiculoAlmacenId: number; origenAlmacenId: number }, userId: number, obs: string, notaPendiente: string) {
    await tx.rutaParada.updateMany({
      where: { rutaId: ruta.id, estatus: 'PENDIENTE' },
      data: { estatus: 'NO_ENTREGADO', notas: notaPendiente, entregadoAt: new Date() },
    });

    // Lo que no se entregó deja de estar "en camino": el pedido lo vuelve a deber.
    const paradas = await tx.rutaParada.findMany({ where: { rutaId: ruta.id }, select: { pedidoId: true } });
    for (const pedidoId of [...new Set(paradas.map((p) => p.pedidoId))]) {
      await tx.pedidoDetalle.updateMany({ where: { pedidoId, cantidadEnTransito: { gt: 0 } }, data: { cantidadEnTransito: 0 } });
      const pedido = await tx.pedido.findUnique({ where: { id: pedidoId }, include: { detalles: true } });
      if (!pedido || ['CONVERTIDO', 'CANCELADO'].includes(pedido.estatus)) continue;
      await tx.pedido.update({ where: { id: pedidoId }, data: { estatus: estatusPorEntrega(pedido.detalles) } });
    }

    const aBordo = await tx.inventario.findMany({ where: { almacenId: ruta.vehiculoAlmacenId, existenciaActual: { gt: 0 } } });
    for (const inv of aBordo) {
      await this.lotes.traspasar(tx, {
        productoId: inv.productoId,
        origenId: ruta.vehiculoAlmacenId,
        destinoId: ruta.origenAlmacenId,
        cantidad: Number(inv.existenciaActual),
        referenciaTipo: 'RUTA',
        referenciaId: ruta.id,
        usuarioId: userId,
        observaciones: obs,
      });
    }
  }

  private async validarPlan(tx: Tx, dto: PlanRutaDto, tenantId?: number | null, exceptoRutaId?: number) {
    const vehiculo = await tx.almacen.findUnique({ where: { id: dto.vehiculoAlmacenId } });
    if (!vehiculo || vehiculo.tipo !== 'VEHICULO' || !vehiculo.activo) {
      throw new BadRequestException('Elige una camioneta: un almacén de tipo "Vehículo" (se da de alta en Almacenes)');
    }
    const origen = await tx.almacen.findUnique({ where: { id: dto.origenAlmacenId } });
    if (!origen || origen.tipo === 'VEHICULO' || !origen.activo) throw new BadRequestException('Elige la bodega de donde sale la mercancía');
    if (origen.sucursalId !== vehiculo.sucursalId) throw new BadRequestException('La camioneta y la bodega deben ser de la misma sucursal');
    await this.asegurarAlcance(origen.sucursalId, tenantId);

    // Cerrar una ruta regresa todo lo que trae la camioneta: dos rutas abiertas en la misma se vaciarían una a otra.
    const ocupada = await tx.ruta.findFirst({
      where: { vehiculoAlmacenId: vehiculo.id, estatus: { in: RUTAS_ABIERTAS }, ...(exceptoRutaId ? { id: { not: exceptoRutaId } } : {}) },
    });
    if (ocupada) throw new BadRequestException(`La camioneta "${vehiculo.nombre}" ya está en la ruta ${ocupada.folio}; ciérrala antes de planear otra`);

    const ids = [...new Set(dto.pedidoIds.map(Number))];
    if (!ids.length) throw new BadRequestException('Agrega al menos un pedido a la ruta');
    const disponibles = await this.pedidosDisponibles(origen.id, exceptoRutaId, tx);
    const pedidos = ids.map((id) => {
      const p = disponibles.find((x) => x.id === id);
      if (!p) throw new BadRequestException(`El pedido #${id} no se puede agregar: ya se entregó, está cancelado, va en otra ruta o es de otra sucursal`);
      return p;
    });
    return { vehiculo, origen, pedidos };
  }

  private async obtener(tx: Tx, id: number, tenantId?: number | null) {
    const ruta = await tx.ruta.findUnique({ where: { id } });
    if (!ruta) throw new NotFoundException('Ruta no encontrada');
    await this.asegurarAlcance(ruta.sucursalId, tenantId);
    return ruta;
  }

  private async asegurarAlcance(sucursalId: number, tenantId?: number | null) {
    const ids = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    if (ids !== null && !ids.includes(sucursalId)) throw new NotFoundException('Ruta no encontrada');
  }

  private enCamino(estatus: string) {
    if (estatus === 'PLANEADA') throw new BadRequestException('La ruta todavía no se carga');
    if (estatus === 'CANCELADA') throw new BadRequestException('Esta ruta está cancelada');
    if (estatus === 'CERRADA') throw new BadRequestException('Esta ruta ya está cerrada');
  }

  private nombrePorOmision(vehiculo: string, fecha: string) {
    const [a, m, d] = fecha.slice(0, 10).split('-');
    return `${vehiculo} — ${d}/${m}/${a}`;
  }
}
