import { Injectable } from '@nestjs/common';
import { EstatusSolicitudCompra, Prisma } from '@prisma/client';
import { aColumna, hoy, p } from '../common/utils/fechas';
import { OpcionProveedor, ordenarProveedores } from '../common/utils/proveedor-preferido';
import { PrismaService } from '../prisma/prisma.service';
import { importe } from './calculos';
import { foliosDeOrden } from './folios';
import { buscarFaltantes } from './resurtido';
import { Agente, Contexto, Decision, Resultado } from './tipos';

// Agente de Compras (ADR-017): convierte la solicitud en una orden en borrador por proveedor.

interface Opcion extends OpcionProveedor {
  proveedor: string;
  /** El que iría en la orden: del proveedor, del inventario o el precio de compra. */
  costo: number;
}
interface Renglon {
  productoId: number;
  descripcion: string;
  cantidad: number;
  iva: number;
  /** La primera es la que se pide. */
  opciones: Opcion[];
}
export interface HechosCompras {
  solicitudId: number;
  folio: string;
  renglones: Renglon[];
  /** Productos dados de baja después de pedirlos. */
  inactivos: number;
  /** Ya no hacen falta, porque llegaron o vienen en camino. */
  quitados: number;
  /** Se piden, pero menos que en la solicitud. */
  bajados: number;
  /** Una persona la rechazó, o se canceló: no hay nada que comprar. */
  cerrada?: Cerrada;
}
interface Cerrada { estatus: string; motivoRechazo: string | null }
export interface EleccionCompras { elecciones: { productoId: number; proveedorId: number }[] }
/** Un no preferido que cuesta menos que el elegido: se avisa al autorizar, no se cambia solo. */
export interface MasBarato { productoId: number; descripcion: string; proveedor: string; costo: number; costoElegido: number }

/** Aprobarla en Requisiciones antes de que Compras la vea no la saca del flujo. */
const COMPRABLES: EstatusSolicitudCompra[] = ['PENDIENTE_APROBACION', 'APROBADA'];
const CERRADAS: EstatusSolicitudCompra[] = ['RECHAZADA', 'CANCELADA'];

@Injectable()
export class AgenteCompras implements Agente<{ solicitudId: number }, HechosCompras, EleccionCompras> {
  readonly departamento = 'COMPRAS' as const;

  constructor(private prisma: PrismaService) {}

  async reunir({ solicitudId }: { solicitudId: number }, ctx: Contexto): Promise<HechosCompras> {
    const solicitud = await this.prisma.solicitudCompra.findUnique({
      where: { id: solicitudId },
      include: { detalles: { include: { producto: { include: { proveedores: { include: { proveedor: true } } } } } } },
    });
    if (!solicitud) throw new Error(`La solicitud ${solicitudId} no existe`);
    const { folio } = solicitud;
    if (CERRADAS.includes(solicitud.estatus)) {
      return { solicitudId, folio, renglones: [], inactivos: 0, quitados: 0, bajados: 0, cerrada: solicitud };
    }
    if (!COMPRABLES.includes(solicitud.estatus)) throw noPendiente(folio);

    const activos = solicitud.detalles.filter((d) => d.producto.estatus === 'ACTIVO');
    const ids = activos.map((d) => d.productoId);
    // Pudo pasar mucho desde que Almacén pidió (una pausa, un reintento): se pide lo que
    // todavía falta, y nunca más que lo solicitado
    const [{ faltantes }, existencias] = await Promise.all([
      buscarFaltantes(this.prisma, ctx.almacenId, ids),
      this.prisma.inventario.findMany({
        where: { almacenId: ctx.almacenId, productoId: { in: ids } },
        select: { productoId: true, ultimoCosto: true },
      }),
    ]);
    const falta = new Map(faltantes.map((f) => [f.productoId, f.sugerido]));
    const costoInventario = new Map(existencias.map((e) => [e.productoId, Number(e.ultimoCosto)]));

    let bajados = 0;
    const renglones: Renglon[] = [];
    for (const { producto, ...d } of activos) {
      const pedida = Number(d.cantidadAprobada ?? d.cantidadSolicitada);
      const cantidad = Math.min(pedida, falta.get(d.productoId) ?? 0);
      if (cantidad <= 0) continue;
      if (cantidad < pedida) bajados++;
      const costoGeneral = costoInventario.get(d.productoId) || Number(producto.precioCompra);
      const opciones = ordenarProveedores(
        producto.proveedores
          .filter((l) => l.activo && l.proveedor.estatus === 'ACTIVO')
          .map((l): Opcion => ({
            proveedorId: l.proveedorId,
            proveedor: l.proveedor.razonSocial,
            esPrincipal: l.esPrincipal,
            costoPropio: Number(l.ultimoCosto),
            costo: Number(l.ultimoCosto) || costoGeneral,
          })),
      );
      renglones.push({ productoId: d.productoId, descripcion: producto.descripcionCorta, cantidad, iva: Number(producto.iva), opciones });
    }
    return {
      solicitudId, folio, renglones, bajados,
      inactivos: solicitud.detalles.length - activos.length,
      quitados: activos.length - renglones.length,
    };
  }

  /** Sin IA: con "el más barato entre los preferidos" no queda nada que elegir. */
  async decidir(hechos: HechosCompras): Promise<Decision<EleccionCompras>> {
    const { renglones } = hechos;
    return {
      datos: {
        elecciones: renglones.filter((r) => r.opciones.length).map((r) => ({ productoId: r.productoId, proveedorId: r.opciones[0].proveedorId })),
      },
      explicacion: `${explicarAjuste(hechos)}${explicar(renglones)}`,
      origen: 'REGLAS',
    };
  }

  async aplicar(tx: Prisma.TransactionClient, hechos: HechosCompras, decision: Decision<EleccionCompras>, ctx: Contexto): Promise<Resultado> {
    if (hechos.cerrada) return sinComprar(hechos.folio, hechos.cerrada);
    const elegido = new Map(decision.datos.elecciones.map((e) => [e.productoId, e.proveedorId]));
    const sinProveedor: { productoId: number; descripcion: string }[] = [];
    const sinCosto: { productoId: number; descripcion: string }[] = [];
    const masBaratos: MasBarato[] = [];
    const porProveedor = new Map<number, { renglon: Renglon; costo: number }[]>();
    for (const renglon of hechos.renglones) {
      const { productoId, descripcion } = renglon;
      const opcion = renglon.opciones.find((o) => o.proveedorId === elegido.get(productoId));
      if (!opcion) sinProveedor.push({ productoId, descripcion });
      else if (!(opcion.costo > 0)) sinCosto.push({ productoId, descripcion });
      else {
        porProveedor.set(opcion.proveedorId, [...(porProveedor.get(opcion.proveedorId) ?? []), { renglon, costo: opcion.costo }]);
        const barato = noPreferidoMasBarato(renglon.opciones, opcion);
        if (barato) {
          masBaratos.push({ productoId, descripcion, proveedor: barato.proveedor, costo: barato.costoPropio, costoElegido: opcion.costoPropio });
        }
      }
    }

    const imposibles = [
      sinProveedor.length && `${sinProveedor.length} sin proveedor`,
      sinCosto.length && `${sinCosto.length} sin costo`,
      hechos.inactivos && `${hechos.inactivos} dado${hechos.inactivos === 1 ? '' : 's'} de baja`,
    ].filter(Boolean);

    // El UPDATE condicionado revisa el estado y aparta la solicitud hasta el final de la
    // transacción: si alguien la rechazó mientras se decidía, no se crea ninguna orden.
    const { count } = await tx.solicitudCompra.updateMany({
      where: { id: hechos.solicitudId, estatus: { in: COMPRABLES } },
      data: porProveedor.size
        ? { updatedAt: new Date() }
        : {
          estatus: 'CANCELADA',
          motivoRechazo: imposibles.length
            ? `No se pudo pedir: ${imposibles.join(', ')}`
            : 'Ya no hace falta: hay existencia suficiente o viene en camino',
        },
    });
    if (count === 0) {
      const ahora = await tx.solicitudCompra.findUnique({ where: { id: hechos.solicitudId }, select: { estatus: true, motivoRechazo: true } });
      if (ahora && CERRADAS.includes(ahora.estatus)) return sinComprar(hechos.folio, ahora);
      throw noPendiente(hechos.folio);
    }

    const ordenIds: number[] = [];
    if (porProveedor.size) {
      const siguienteFolio = await foliosDeOrden(tx);
      for (const [proveedorId, compras] of porProveedor) {
        const orden = await tx.ordenCompra.create({
          data: {
            folio: siguienteFolio(),
            sucursalId: ctx.sucursalId,
            proveedorId,
            almacenDestinoId: ctx.almacenId,
            fechaOrden: aColumna(hoy()),
            estatus: 'BORRADOR',
            creadoPor: ctx.usuarioId,
            solicitudId: hechos.solicitudId,
            ...renglonesConTotales(compras),
          },
        });
        ordenIds.push(orden.id);
      }
    }

    const hecho = ordenIds.length
      ? `${ordenIds.length} ${ordenIds.length === 1 ? 'orden' : 'órdenes'} en borrador de la solicitud ${hechos.folio}`
      : `Solicitud ${hechos.folio} cancelada: ${imposibles.length ? 'no se pudo pedir ningún producto' : 'lo que pedía ya no hace falta'}`;
    return {
      resumen: [hecho, ...imposibles].join(', '),
      salida: { ordenIds, sinProveedor, sinCosto, masBaratos },
      ...(ordenIds.length ? { siguiente: { destino: 'FINANZAS' as const, entrada: { ordenIds } } } : {}),
    };
  }
}

const noPendiente = (folio: string) => new Error(`La solicitud ${folio} no está pendiente de comprar`);

/** Fin normal del flujo: no es un error ni se reintenta. */
const sinComprar = (folio: string, { estatus, motivoRechazo }: Cerrada): Resultado => ({
  resumen: `La solicitud ${folio} está ${estatus.toLowerCase()}: no se hizo ninguna orden`,
  explicacion: motivoRechazo ? `Motivo: ${motivoRechazo}` : 'No tiene un motivo escrito.',
  salida: { ordenIds: [], sinProveedor: [], sinCosto: [], masBaratos: [] },
});

/** Sólo cuando se eligió a un preferido y los dos costos son del proveedor, no el general. */
function noPreferidoMasBarato(opciones: Opcion[], elegido: Opcion): Opcion | undefined {
  if (!elegido.esPrincipal || !(elegido.costoPropio > 0)) return undefined;
  return ordenarProveedores(opciones.filter((o) => !o.esPrincipal && o.costoPropio > 0 && o.costoPropio < elegido.costoPropio))[0];
}

function renglonesConTotales(compras: { renglon: Renglon; costo: number }[]) {
  let subtotal = 0;
  let iva = 0;
  const create = compras.map(({ renglon, costo }) => {
    const monto = importe(renglon.cantidad, costo, renglon.iva);
    subtotal += monto.subtotal;
    iva += monto.iva;
    return {
      productoId: renglon.productoId,
      cantidadOrdenada: renglon.cantidad,
      costoUnitario: costo,
      iva: renglon.iva,
      subtotal: p(monto.subtotal),
      total: p(monto.subtotal + monto.iva),
    };
  });
  return { subtotal: p(subtotal), iva: p(iva), total: p(subtotal + iva), detalles: { create } };
}

/** Lo que cambió respecto a la solicitud, o vacío. */
function explicarAjuste({ quitados, bajados }: HechosCompras): string {
  const partes = [
    quitados && (quitados === 1 ? 'se quitó 1 producto que ya no hace falta' : `se quitaron ${quitados} productos que ya no hacen falta`),
    bajados && `se bajó la cantidad de ${bajados}`,
  ].filter(Boolean);
  return partes.length ? `Con la existencia y las órdenes de ahora, ${partes.join(' y ')}. ` : '';
}

function explicar(renglones: Renglon[]): string {
  const preferido = renglones.filter((r) => r.opciones[0]?.esPrincipal).length;
  const sinProveedor = renglones.filter((r) => !r.opciones.length).length;
  const barato = renglones.length - preferido - sinProveedor;
  const partes = [
    preferido && `${preferido} con un proveedor preferido`,
    barato && `${barato} con el más barato, por no tener preferido`,
    sinProveedor && `${sinProveedor} sin proveedor activo`,
  ].filter(Boolean);
  return partes.length ? `Productos: ${partes.join('; ')}.` : 'La solicitud no tiene productos por pedir.';
}
