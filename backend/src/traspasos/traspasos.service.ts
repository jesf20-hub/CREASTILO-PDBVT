import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { InventarioLotesService, Porcion, siguienteFolio } from '../common/services/inventario-lotes.service';
import { resolverMotivo } from '../motivos/resolver-motivo';
import { motivoDeFaltante, registrarMerma } from '../mermas/mermas.service';
import { CancelarTraspasoDto, EnviarTraspasoDto, RecibirTraspasoDto } from './traspasos.dto';

const EPS = 0.0005;
const TX = { timeout: 30000 };

/**
 * Traspaso con envío y recepción (Fase 2, del CRM Abarrotera).
 *
 * Enviar saca la mercancía del origen por PEPS y guarda de qué lotes salió.
 * Mientras viaja no está en ningún almacén. Recibir la mete al destino con el
 * mismo lote, costo y caducidad. La diferencia queda como faltante del envío y,
 * desde la Fase 5 (ADR-015), también como merma en el destino: entra todo lo enviado
 * y en el mismo acto sale lo que no llegó, de esos lotes y a su costo. Antes el
 * faltante salía del origen y no entraba a ningún lado: no era merma ni costo.
 * Cancelar (antes de recibir) la regresa al origen.
 */
@Injectable()
export class TraspasosService {
  constructor(
    private prisma: PrismaService,
    private tenantScope: TenantScopeService,
    private lotes: InventarioLotesService,
  ) {}

  private include = {
    origen: { select: { id: true, codigo: true, nombre: true, sucursalId: true } },
    destino: { select: { id: true, codigo: true, nombre: true, sucursalId: true } },
    detalles: { include: { producto: { select: { id: true, codigoInterno: true, descripcionCorta: true } } } },
  } satisfies Prisma.TraspasoInclude;

  async findAll(query: { estatus?: string; almacenId?: string; page?: string | number; limit?: string | number }, tenantId?: number | null) {
    const page = Number(query.page) || 1;
    const limit = Math.min(Number(query.limit) || 20, 100);
    const where: Prisma.TraspasoWhereInput = {};
    if (query.estatus) where.estatus = query.estatus;
    const ids = await this.tenantScope.getAlmacenIdsForTenant(tenantId);
    const and: Prisma.TraspasoWhereInput[] = [];
    if (query.almacenId) {
      const a = Number(query.almacenId);
      and.push({ OR: [{ almacenOrigenId: a }, { almacenDestinoId: a }] });
    }
    if (ids !== null) and.push({ OR: [{ almacenOrigenId: { in: ids } }, { almacenDestinoId: { in: ids } }] });
    if (and.length) where.AND = and;

    const [data, total] = await Promise.all([
      this.prisma.traspaso.findMany({ where, include: this.include, orderBy: { id: 'desc' }, skip: (page - 1) * limit, take: limit }),
      this.prisma.traspaso.count({ where }),
    ]);
    return { data: data.map((t) => this.conTotales(t)), total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: number, tenantId?: number | null) {
    const t = await this.prisma.traspaso.findUnique({ where: { id }, include: this.include });
    if (!t) throw new NotFoundException('Traspaso no encontrado');
    await this.asegurarAlcance([t.almacenOrigenId, t.almacenDestinoId], tenantId);
    return this.conTotales(t);
  }

  async enviar(dto: EnviarTraspasoDto, userId: number, tenantId?: number | null) {
    if (dto.almacenOrigenId === dto.almacenDestinoId) throw new BadRequestException('Los almacenes deben ser diferentes');
    const id = await this.prisma.$transaction(async (tx) => {
      const [origen, destino] = await Promise.all([
        tx.almacen.findUnique({ where: { id: dto.almacenOrigenId } }),
        tx.almacen.findUnique({ where: { id: dto.almacenDestinoId } }),
      ]);
      if (!origen?.activo || !destino?.activo) throw new BadRequestException('Almacén no válido');
      if (origen.tipo === 'VEHICULO' || destino.tipo === 'VEHICULO') {
        throw new BadRequestException('Las camionetas se cargan y descargan desde Rutas de reparto');
      }
      await this.asegurarAlcance([origen.id], tenantId);
      const motivo = await resolverMotivo(tx, 'TRASPASO', dto.motivoId, dto.notas, false);

      // Un producto repetido en la lista se junta en una línea.
      const items = new Map<number, number>();
      for (const i of dto.items) items.set(i.productoId, (items.get(i.productoId) ?? 0) + i.cantidad);

      const traspaso = await tx.traspaso.create({
        data: {
          folio: await siguienteFolio(tx.traspaso, 'TR'),
          almacenOrigenId: origen.id,
          almacenDestinoId: destino.id,
          motivoId: motivo.id,
          notas: motivo.texto,
          enviadoPorId: userId,
        },
      });
      for (const [productoId, cantidad] of items) {
        const porciones = await this.lotes.salida(tx, {
          productoId, almacenId: origen.id, cantidad, tipo: 'TRASPASO_SALIDA',
          referenciaTipo: 'TRASPASO', referenciaId: traspaso.id, usuarioId: userId,
          observaciones: `Envío ${traspaso.folio} a ${destino.nombre}`,
        });
        const costo = porciones.reduce((s, p) => s + p.costo * p.cantidad, 0) / cantidad;
        await tx.traspasoDetalle.create({
          data: { traspasoId: traspaso.id, productoId, cantidadEnviada: cantidad, costoUnitario: costo, porciones: porciones as unknown as Prisma.InputJsonValue },
        });
      }
      return traspaso.id;
    }, TX);
    return this.findOne(id, tenantId);
  }

  async recibir(id: number, dto: RecibirTraspasoDto, userId: number, tenantId?: number | null) {
    await this.prisma.$transaction(async (tx) => {
      const t = await tx.traspaso.findUnique({ where: { id }, include: { detalles: true, origen: true } });
      if (!t) throw new NotFoundException('Traspaso no encontrado');
      await this.asegurarAlcance([t.almacenDestinoId], tenantId);
      if (t.estatus !== 'ENVIADO') throw new BadRequestException(`El traspaso ${t.folio} ya se ${t.estatus === 'CANCELADO' ? 'canceló' : 'recibió'}`);

      const llegadas = dto.items ? new Map(dto.items.map((i) => [i.detalleId, i.cantidad])) : null;
      if (llegadas && [...llegadas.keys()].some((k) => !t.detalles.some((d) => d.id === k))) {
        throw new BadRequestException('Hay líneas que no son de este traspaso');
      }
      let faltante = false;
      let motivoFaltante: number | null = null;
      for (const d of t.detalles) {
        const enviada = Number(d.cantidadEnviada);
        const llego = llegadas ? llegadas.get(d.id) ?? 0 : enviada;
        if (llego > enviada + EPS) throw new BadRequestException('No puede llegar más de lo que se envió');
        const porciones = d.porciones as unknown as Porcion[];
        const falta = llego + EPS < enviada ? InventarioLotesService.resto(porciones, llego) : [];
        if (falta.length) faltante = true;
        await this.lotes.entrada(tx, {
          productoId: d.productoId, almacenId: t.almacenDestinoId, tipo: 'TRASPASO_ENTRADA',
          porciones: falta.length ? porciones : InventarioLotesService.tomar(porciones, llego),
          referenciaTipo: 'TRASPASO', referenciaId: t.id, usuarioId: userId,
          observaciones: `Recepción ${t.folio} desde ${t.origen.nombre}`,
        });
        if (falta.length) {
          motivoFaltante ??= await motivoDeFaltante(tx, dto.motivoFaltanteId);
          // Los lotes del destino tienen otro id: se buscan por su número.
          const deLotes = [];
          for (const p of falta) {
            const lote = p.numeroLote
              ? await tx.productoLote.findUnique({ where: { productoId_almacenId_numeroLote: { productoId: d.productoId, almacenId: t.almacenDestinoId, numeroLote: p.numeroLote } } })
              : null;
            deLotes.push({ loteId: lote?.id ?? null, cantidad: p.cantidad, costo: p.costo });
          }
          await registrarMerma(tx, this.lotes, {
            productoId: d.productoId, almacenId: t.almacenDestinoId,
            cantidad: Math.round(deLotes.reduce((s, x) => s + x.cantidad, 0) * 10000) / 10000,
            motivoId: motivoFaltante, notas: `Faltante en la recepción de ${t.folio} desde ${t.origen.nombre}`,
            usuarioId: userId, deLotes, origenTipo: 'TRASPASO', origenId: t.id,
          });
        }
        await tx.traspasoDetalle.update({ where: { id: d.id }, data: { cantidadRecibida: llego } });
      }
      await tx.traspaso.update({
        where: { id },
        data: {
          estatus: faltante ? 'RECIBIDO_CON_FALTANTE' : 'RECIBIDO',
          recibidoPorId: userId,
          recibidoAt: new Date(),
          notasRecepcion: dto.notas?.trim() || null,
        },
      });
    }, TX);
    return this.findOne(id, tenantId);
  }

  async cancelar(id: number, dto: CancelarTraspasoDto, userId: number, tenantId?: number | null) {
    const motivo = dto.motivo?.trim();
    if (!motivo) throw new BadRequestException('Indica el motivo');
    await this.prisma.$transaction(async (tx) => {
      const t = await tx.traspaso.findUnique({ where: { id }, include: { detalles: true } });
      if (!t) throw new NotFoundException('Traspaso no encontrado');
      await this.asegurarAlcance([t.almacenOrigenId], tenantId);
      if (t.estatus !== 'ENVIADO') throw new BadRequestException('Solo se cancela un traspaso que no se ha recibido');
      for (const d of t.detalles) {
        await this.lotes.entrada(tx, {
          productoId: d.productoId, almacenId: t.almacenOrigenId, tipo: 'TRASPASO_ENTRADA',
          porciones: d.porciones as unknown as Porcion[],
          referenciaTipo: 'TRASPASO', referenciaId: t.id, usuarioId: userId,
          observaciones: `Cancelación ${t.folio}: ${motivo}`,
        });
      }
      await tx.traspaso.update({
        where: { id },
        data: { estatus: 'CANCELADO', canceladoPorId: userId, canceladoAt: new Date(), motivoCancelacion: motivo },
      });
    }, TX);
    return this.findOne(id, tenantId);
  }

  private conTotales<T extends { detalles: { cantidadEnviada: unknown; cantidadRecibida: unknown; costoUnitario: unknown }[] }>(t: T) {
    let valorEnviado = 0;
    let valorFaltante = 0;
    for (const d of t.detalles) {
      const costo = Number(d.costoUnitario);
      valorEnviado += Number(d.cantidadEnviada) * costo;
      if (d.cantidadRecibida != null) valorFaltante += (Number(d.cantidadEnviada) - Number(d.cantidadRecibida)) * costo;
    }
    return { ...t, valorEnviado: Math.round(valorEnviado * 100) / 100, valorFaltante: Math.round(valorFaltante * 100) / 100 };
  }

  private async asegurarAlcance(almacenIds: number[], tenantId?: number | null) {
    const ids = await this.tenantScope.getAlmacenIdsForTenant(tenantId);
    if (ids !== null && !almacenIds.some((a) => ids.includes(a))) throw new NotFoundException('Traspaso no encontrado');
  }
}
