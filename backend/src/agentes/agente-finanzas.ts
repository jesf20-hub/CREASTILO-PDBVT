import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { aColumna, c, hoy, p, sumarDias } from '../common/utils/fechas';
import { PrismaService } from '../prisma/prisma.service';
import { dictaminar, importe, masEstricto } from './calculos';
import { CerebroService } from './cerebro.service';
import { Agente, Contexto, Decision, Dictamen, Resultado } from './tipos';

// Agente de Finanzas (ADR-017): dice si alcanza el dinero y pasa las órdenes a autorizar.
// Autorizar o rechazar es de una persona. Los hechos van en centavos y la salida en pesos.

interface OrdenPorRevisar { ordenId: number; folio: string; proveedor: string; total: number }
export interface HechosFinanzas {
  /** En el orden en que se revisan: cada una cuenta las anteriores. */
  ordenes: OrdenPorRevisar[];
  hayBancos: boolean;
  bancos: number;
  porPagar: number;
  /** Lo aprobado que todavía no se recibe. */
  porRecibir: number;
  reserva: number;
  diasVencimiento: number;
}
export interface RevisionFinanzas {
  /** Órdenes que la IA endureció; el resto lleva el dictamen de las reglas. */
  endurecidas: { ordenId: number; dictamen: Dictamen }[];
  comentario?: string;
}

const ESQUEMA = {
  type: 'object',
  properties: {
    dictamenes: {
      type: 'array',
      items: {
        type: 'object',
        properties: { ordenId: { type: 'integer' }, dictamen: { type: 'string', enum: ['CON_RESERVA', 'DESFAVORABLE'] } },
        required: ['ordenId', 'dictamen'],
        additionalProperties: false,
      },
    },
    explicacion: { type: 'string' },
  },
  required: ['dictamenes', 'explicacion'],
  additionalProperties: false,
};

const INSTRUCCIONES =
  'Eres el encargado de finanzas de una tienda de abarrotes en México y revisas si alcanza el dinero para unas compras. ' +
  'Las cifras están en pesos. Cada orden trae el dictamen de las reglas; de menos a más estricto son FAVORABLE, ' +
  'CON_RESERVA y DESFAVORABLE. Puedes hacerlo más estricto, nunca menos. ' +
  'En "dictamenes" pon sólo las órdenes que quieras endurecer; si ninguna, déjalo vacío.';

@Injectable()
export class AgenteFinanzas implements Agente<{ ordenIds: number[] }, HechosFinanzas, RevisionFinanzas> {
  readonly departamento = 'FINANZAS' as const;

  constructor(private prisma: PrismaService, private cerebro: CerebroService) {}

  async reunir({ ordenIds }: { ordenIds: number[] }, ctx: Contexto): Promise<HechosFinanzas> {
    const { reservaMinima = 0, diasVencimiento = 30 } = ctx.parametros;
    const deLaSucursal = { OR: [{ sucursalId: ctx.sucursalId }, { sucursalId: null }] };
    const [ordenes, cuentas, vencen, aprobadas] = await Promise.all([
      this.prisma.ordenCompra.findMany({
        where: { id: { in: ordenIds }, estatus: 'BORRADOR' },
        orderBy: { id: 'asc' },
        select: { id: true, folio: true, total: true, proveedor: { select: { razonSocial: true } } },
      }),
      this.prisma.cuentaBancaria.findMany({
        where: { activa: true, moneda: 'MXN', ...deLaSucursal },
        select: { id: true, saldoInicial: true },
      }),
      this.prisma.cuentaPagar.aggregate({
        where: {
          saldoPendiente: { gt: 0 },
          estatus: { notIn: ['CANCELADA', 'PAGADA_TOTAL'] },
          fechaVencimiento: { lte: aColumna(sumarDias(hoy(), diasVencimiento)) },
          ...deLaSucursal,
        },
        _sum: { saldoPendiente: true },
      }),
      // Lo ya recibido no se cuenta aquí: pasa a cuentas por pagar cuando se captura su factura
      this.prisma.ordenCompraDetalle.findMany({
        where: { orden: { sucursalId: ctx.sucursalId, estatus: { in: ['APROBADA', 'RECIBIDA_PARCIAL'] } } },
        select: { cantidadOrdenada: true, cantidadRecibida: true, costoUnitario: true, iva: true },
      }),
    ]);
    const movimientos = await this.prisma.movimientoBancario.groupBy({
      by: ['tipo'],
      where: { cuentaBancariaId: { in: cuentas.map((x) => x.id) }, estatus: 'ACTIVO' },
      _sum: { monto: true },
    });

    let bancos = cuentas.reduce((s, x) => s + c(x.saldoInicial), 0);
    for (const m of movimientos) bancos += (m.tipo === 'DEPOSITO' ? 1 : -1) * c(m._sum.monto);
    let porRecibir = 0;
    for (const d of aprobadas) {
      const falta = Math.max(0, Number(d.cantidadOrdenada) - Number(d.cantidadRecibida));
      const monto = importe(falta, Number(d.costoUnitario), Number(d.iva));
      porRecibir += monto.subtotal + monto.iva;
    }
    return {
      ordenes: ordenes.map((o) => ({ ordenId: o.id, folio: o.folio, proveedor: o.proveedor.razonSocial, total: c(o.total) })),
      hayBancos: cuentas.length > 0,
      bancos,
      porPagar: c(vencen._sum.saldoPendiente),
      porRecibir,
      reserva: c(reservaMinima),
      diasVencimiento,
    };
  }

  async decidir(hechos: HechosFinanzas): Promise<Decision<RevisionFinanzas>> {
    const explicacion = explicarDisponible(hechos);
    const reglas: Decision<RevisionFinanzas> = { datos: { endurecidas: [] }, explicacion, origen: 'REGLAS' };
    const revisadas = revisar(hechos, hechos.ordenes);
    // La IA sólo puede endurecer: si todo es desfavorable no hay nada que preguntarle
    if (revisadas.every((r) => r.dictamen === 'DESFAVORABLE')) return reglas;

    const ia = await this.cerebro.decidir<RevisionFinanzas['endurecidas']>({
      instrucciones: INSTRUCCIONES,
      hechos: {
        hayCuentasBancarias: hechos.hayBancos,
        saldoBancos: p(hechos.bancos),
        porPagar: p(hechos.porPagar),
        aprobadoSinRecibir: p(hechos.porRecibir),
        reservaMinima: p(hechos.reserva),
        ordenes: revisadas.map((r) => ({
          ordenId: r.ordenId, proveedor: r.proveedor, total: p(r.total), disponible: p(r.disponible), queda: p(r.queda), dictamen: r.dictamen,
        })),
      },
      esquema: ESQUEMA,
      validar: (x) => validar(x, revisadas),
    });
    if (!ia) return reglas;
    // Con nombre, para que no se confunda con una cifra calculada
    const comentario = `Comentario de la IA: ${ia.explicacion}`;
    return {
      datos: { endurecidas: ia.datos, comentario },
      explicacion: `${explicacion} ${comentario}`,
      origen: 'IA',
    };
  }

  async aplicar(tx: Prisma.TransactionClient, hechos: HechosFinanzas, decision: Decision<RevisionFinanzas>): Promise<Resultado> {
    // El estado se revisa en el mismo UPDATE: una orden cancelada mientras se decidía no revive
    const vivas: OrdenPorRevisar[] = [];
    for (const orden of hechos.ordenes) {
      const { count } = await tx.ordenCompra.updateMany({
        where: { id: orden.ordenId, estatus: 'BORRADOR' },
        data: { estatus: 'PENDIENTE_APROBACION' },
      });
      if (count) vivas.push(orden);
    }
    if (!vivas.length) return { resumen: 'Ya no hay órdenes en borrador que revisar', salida: { dictamenes: [] } };

    // Se vuelve a calcular con las que quedaron, para no descontar una cancelada
    const { endurecidas, comentario } = decision.datos;
    const pedido = new Map(endurecidas.map((e) => [e.ordenId, e.dictamen]));
    const dictamenes = revisar(hechos, vivas).map((r) => {
      const dictamen = masEstricto(r.dictamen, pedido.get(r.ordenId) ?? r.dictamen);
      const montos = explicarOrden(hechos, r);
      return {
        ordenId: r.ordenId,
        folio: r.folio,
        total: p(r.total),
        disponible: p(r.disponible),
        queda: p(r.queda),
        dictamen,
        explicacion: comentario ? `${montos} ${comentario}` : montos,
      };
    });
    const cuantas = (d: Dictamen) => dictamenes.filter((x) => x.dictamen === d).length;
    return {
      resumen:
        `Órdenes por autorizar: ${dictamenes.length} (${cuantas('FAVORABLE')} favorables, ` +
        `${cuantas('CON_RESERVA')} con reserva, ${cuantas('DESFAVORABLE')} desfavorables)`,
      salida: { dictamenes },
      siguiente: { destino: 'DIRECCION', entrada: { ordenIds: vivas.map((o) => o.ordenId) } },
    };
  }
}

interface Revisada extends OrdenPorRevisar { disponible: number; queda: number; dictamen: Dictamen }

/** Dictamen de las reglas para cada orden, descontando las anteriores de la lista. */
function revisar(h: HechosFinanzas, ordenes: OrdenPorRevisar[]): Revisada[] {
  let disponible = h.bancos - h.porPagar - h.porRecibir;
  return ordenes.map((orden) => {
    const antes = disponible;
    disponible -= orden.total;
    const dictamen = dictaminar({ disponible: antes, total: orden.total, reserva: h.reserva, hayBancos: h.hayBancos });
    return { ...orden, disponible: antes, queda: disponible, dictamen };
  });
}

/** Lo que la IA endurece, o null si algo se sale de las opciones o suaviza un dictamen. */
function validar(x: any, revisadas: Revisada[]): RevisionFinanzas['endurecidas'] | null {
  if (!Array.isArray(x.dictamenes)) return null;
  const vistas = new Set<number>();
  const endurecidas: RevisionFinanzas['endurecidas'] = [];
  for (const d of x.dictamenes) {
    const orden = revisadas.find((r) => r.ordenId === d?.ordenId);
    if (!orden || vistas.has(orden.ordenId)) return null;
    // Un dictamen más suave, o que no existe, no le gana al de las reglas
    if (masEstricto(orden.dictamen, d.dictamen) !== d.dictamen) return null;
    vistas.add(orden.ordenId);
    endurecidas.push({ ordenId: orden.ordenId, dictamen: d.dictamen });
  }
  return endurecidas;
}

const pesos = (centavos: number) => p(centavos).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });

function explicarDisponible(h: HechosFinanzas): string {
  const bancos = h.hayBancos ? `Bancos ${pesos(h.bancos)}` : 'No hay cuentas bancarias capturadas';
  return (
    `${bancos}, por pagar vencido o a ${h.diasVencimiento} días ${pesos(h.porPagar)}, ` +
    `aprobado sin recibir ${pesos(h.porRecibir)}: disponible ${pesos(h.bancos - h.porPagar - h.porRecibir)}.`
  );
}

function explicarOrden(h: HechosFinanzas, r: Revisada): string {
  const montos = `Disponible ${pesos(r.disponible)}, compra ${pesos(r.total)}, quedan ${pesos(r.queda)}; reserva ${pesos(h.reserva)}.`;
  return h.hayBancos ? montos : `No hay cuentas bancarias capturadas. ${montos}`;
}
