import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { aColumna, hoy, p } from '../common/utils/fechas';
import { PrismaService } from '../prisma/prisma.service';
import { importe } from './calculos';
import { CerebroService } from './cerebro.service';
import { foliosDeOrden } from './folios';
import { Agente, Contexto, Decision, Resultado } from './tipos';

// Agente de Compras (ADR-017): convierte la solicitud en una orden en borrador por proveedor.

interface Opcion {
  proveedorId: number;
  proveedor: string;
  esPrincipal: boolean;
  /** Último costo de este proveedor; 0 si no lo tiene capturado. */
  costoPropio: number;
  /** El que iría en la orden: del proveedor, del inventario o el precio de compra. */
  costo: number;
}
interface Renglon {
  productoId: number;
  descripcion: string;
  cantidad: number;
  iva: number;
  /** La primera es la que eligen las reglas. */
  opciones: Opcion[];
}
export interface HechosCompras {
  solicitudId: number;
  folio: string;
  renglones: Renglon[];
  /** Productos dados de baja después de pedirlos. */
  inactivos: number;
}
export interface EleccionCompras { elecciones: { productoId: number; proveedorId: number }[] }

const ESQUEMA = {
  type: 'object',
  properties: {
    cambios: {
      type: 'array',
      items: {
        type: 'object',
        properties: { productoId: { type: 'integer' }, proveedorId: { type: 'integer' } },
        required: ['productoId', 'proveedorId'],
        additionalProperties: false,
      },
    },
    explicacion: { type: 'string' },
  },
  required: ['cambios', 'explicacion'],
  additionalProperties: false,
};

const INSTRUCCIONES =
  'Eres el comprador de una tienda de abarrotes en México y eliges a qué proveedor pedirle cada producto. ' +
  'Cada producto trae el proveedor elegido por las reglas ("proveedorSugeridoId"), el de menor costo ("proveedorMasBaratoId") ' +
  'y sus opciones con costo. ' +
  'En "cambios" pon sólo los productos en los que convenga otro proveedor, con un proveedorId de las opciones ' +
  'de ese mismo producto. Si todo está bien, deja "cambios" vacío.';

@Injectable()
export class AgenteCompras implements Agente<{ solicitudId: number }, HechosCompras, EleccionCompras> {
  readonly departamento = 'COMPRAS' as const;

  constructor(private prisma: PrismaService, private cerebro: CerebroService) {}

  async reunir({ solicitudId }: { solicitudId: number }, ctx: Contexto): Promise<HechosCompras> {
    const solicitud = await this.prisma.solicitudCompra.findUnique({
      where: { id: solicitudId },
      include: { detalles: { include: { producto: { include: { proveedores: { include: { proveedor: true } } } } } } },
    });
    if (!solicitud) throw new Error(`La solicitud ${solicitudId} no existe`);
    if (solicitud.estatus !== 'PENDIENTE_APROBACION') throw yaNoPendiente(solicitud.folio);

    const activos = solicitud.detalles.filter((d) => d.producto.estatus === 'ACTIVO');
    const existencias = await this.prisma.inventario.findMany({
      where: { almacenId: ctx.almacenId, productoId: { in: activos.map((d) => d.productoId) } },
      select: { productoId: true, ultimoCosto: true },
    });
    const costoInventario = new Map(existencias.map((e) => [e.productoId, Number(e.ultimoCosto)]));

    const renglones = activos.map(({ producto, ...d }): Renglon => {
      const costoGeneral = costoInventario.get(d.productoId) || Number(producto.precioCompra);
      const opciones = producto.proveedores
        .filter((l) => l.activo && l.proveedor.estatus === 'ACTIVO')
        .map((l): Opcion => ({
          proveedorId: l.proveedorId,
          proveedor: l.proveedor.razonSocial,
          esPrincipal: l.esPrincipal,
          costoPropio: Number(l.ultimoCosto),
          costo: Number(l.ultimoCosto) || costoGeneral,
        }))
        .sort(preferencia);
      return {
        productoId: d.productoId,
        descripcion: producto.descripcionCorta,
        cantidad: Number(d.cantidadAprobada ?? d.cantidadSolicitada),
        iva: Number(producto.iva),
        opciones,
      };
    });
    return { solicitudId, folio: solicitud.folio, renglones, inactivos: solicitud.detalles.length - activos.length };
  }

  async decidir({ renglones }: HechosCompras): Promise<Decision<EleccionCompras>> {
    const conProveedor = renglones.filter((r) => r.opciones.length);
    const reglas: Decision<EleccionCompras> = {
      datos: { elecciones: conProveedor.map((r) => ({ productoId: r.productoId, proveedorId: r.opciones[0].proveedorId })) },
      explicacion: explicar(renglones),
      origen: 'REGLAS',
    };
    // Sólo se ofrecen proveedores con costo: elegir otro sacaría el producto de la orden
    const elegibles = conProveedor
      .map((r) => ({ ...r, opciones: r.opciones.filter((o) => o.costo > 0), sugerido: r.opciones[0].proveedorId }))
      .filter((r) => r.opciones.some((o) => o.proveedorId !== r.sugerido));
    if (!elegibles.length) return reglas;

    const ia = await this.cerebro.decidir<EleccionCompras>({
      instrucciones: INSTRUCCIONES,
      hechos: {
        productos: elegibles.map((r) => ({
          productoId: r.productoId,
          producto: r.descripcion,
          cantidad: r.cantidad,
          proveedorSugeridoId: r.sugerido,
          // Ya calculado: comparando por su cuenta, el modelo a veces decía que el sugerido era el más barato
          proveedorMasBaratoId: masBarato(r.opciones).proveedorId,
          opciones: r.opciones.map(({ costoPropio, ...o }) => ({ ...o, costoEsDelProveedor: costoPropio > 0 })),
        })),
      },
      esquema: ESQUEMA,
      validar: (x) => validar(x, elegibles, reglas.datos),
    });
    return ia ? { ...ia, origen: 'IA' } : reglas;
  }

  async aplicar(tx: Prisma.TransactionClient, hechos: HechosCompras, decision: Decision<EleccionCompras>, ctx: Contexto): Promise<Resultado> {
    const elegido = new Map(decision.datos.elecciones.map((e) => [e.productoId, e.proveedorId]));
    const sinProveedor: { productoId: number; descripcion: string }[] = [];
    const sinCosto: { productoId: number; descripcion: string }[] = [];
    const porProveedor = new Map<number, { renglon: Renglon; costo: number }[]>();
    for (const renglon of hechos.renglones) {
      const { productoId, descripcion } = renglon;
      const opcion = renglon.opciones.find((o) => o.proveedorId === elegido.get(productoId));
      if (!opcion) sinProveedor.push({ productoId, descripcion });
      else if (!(opcion.costo > 0)) sinCosto.push({ productoId, descripcion });
      else porProveedor.set(opcion.proveedorId, [...(porProveedor.get(opcion.proveedorId) ?? []), { renglon, costo: opcion.costo }]);
    }

    // El UPDATE condicionado revisa el estado y aparta la solicitud hasta el final de la
    // transacción: si alguien la rechazó mientras se decidía, no se crea ninguna orden.
    const { count } = await tx.solicitudCompra.updateMany({
      where: { id: hechos.solicitudId, estatus: 'PENDIENTE_APROBACION' },
      data: porProveedor.size
        ? { updatedAt: new Date() }
        : { estatus: 'CANCELADA', motivoRechazo: 'Ningún producto tiene proveedor y costo capturados' },
    });
    if (count === 0) throw yaNoPendiente(hechos.folio);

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

    const pendientes = [
      sinProveedor.length && `${sinProveedor.length} sin proveedor`,
      sinCosto.length && `${sinCosto.length} sin costo`,
      hechos.inactivos && `${hechos.inactivos} dado${hechos.inactivos === 1 ? '' : 's'} de baja`,
    ].filter(Boolean);
    const hecho = ordenIds.length
      ? `${ordenIds.length} ${ordenIds.length === 1 ? 'orden' : 'órdenes'} en borrador de la solicitud ${hechos.folio}`
      : `Solicitud ${hechos.folio} cancelada: no quedó nada que pedir`;
    return {
      resumen: [hecho, ...pendientes].join(', '),
      salida: { ordenIds, sinProveedor, sinCosto },
      ...(ordenIds.length ? { siguiente: { destino: 'FINANZAS' as const, entrada: { ordenIds } } } : {}),
    };
  }
}

const yaNoPendiente = (folio: string) => new Error(`La solicitud ${folio} ya no está pendiente`);

/** Primero el principal; después el más barato, dejando al final a los que no tienen costo propio. */
function preferencia(a: Opcion, b: Opcion): number {
  return (
    Number(b.esPrincipal) - Number(a.esPrincipal) ||
    Number(b.costoPropio > 0) - Number(a.costoPropio > 0) ||
    a.costoPropio - b.costoPropio ||
    a.proveedorId - b.proveedorId
  );
}

/** Un costo general no dice cuánto cobra ese proveedor: sólo cuenta si nadie tiene costo propio. */
function masBarato(opciones: Opcion[]): Opcion {
  return [...opciones].sort((a, b) => Number(b.costoPropio > 0) - Number(a.costoPropio > 0) || a.costo - b.costo)[0];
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

function explicar(renglones: Renglon[]): string {
  const principal = renglones.filter((r) => r.opciones[0]?.esPrincipal).length;
  const sinProveedor = renglones.filter((r) => !r.opciones.length).length;
  const barato = renglones.length - principal - sinProveedor;
  const partes = [
    principal && `${principal} con su proveedor principal`,
    barato && `${barato} con el más barato, por no tener principal`,
    sinProveedor && `${sinProveedor} sin proveedor activo`,
  ].filter(Boolean);
  return partes.length ? `Productos: ${partes.join('; ')}.` : 'La solicitud no tiene productos por pedir.';
}

/** Aplica los cambios de la IA a la elección de las reglas, o null si alguno se sale de las opciones. */
function validar(x: any, elegibles: Renglon[], reglas: EleccionCompras): EleccionCompras | null {
  if (!Array.isArray(x.cambios)) return null;
  const elegido = new Map(reglas.elecciones.map((e) => [e.productoId, e.proveedorId]));
  const vistos = new Set<number>();
  for (const cambio of x.cambios) {
    const renglon = elegibles.find((r) => r.productoId === cambio?.productoId);
    if (!renglon || vistos.has(renglon.productoId)) return null;
    if (!renglon.opciones.some((o) => o.proveedorId === cambio.proveedorId)) return null;
    vistos.add(renglon.productoId);
    elegido.set(renglon.productoId, cambio.proveedorId);
  }
  return { elecciones: [...elegido].map(([productoId, proveedorId]) => ({ productoId, proveedorId })) };
}
