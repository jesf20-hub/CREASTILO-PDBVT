import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { aColumna, hoy } from '../common/utils/fechas';
import { PrismaService } from '../prisma/prisma.service';
import { faltante } from './calculos';
import { CerebroService } from './cerebro.service';
import { foliosDeSolicitud } from './folios';
import { Agente, Contexto, Decision, Resultado } from './tipos';

// Agente de Almacén (ADR-017): detecta lo que falta y lo pide a Compras en una solicitud.

type Prioridad = 'NORMAL' | 'ALTA';

interface Candidato {
  productoId: number;
  descripcion: string;
  /** Existencia actual menos la comprometida. */
  disponible: number;
  enCamino: number;
  puntoReorden: number;
  minimo: number;
  sugerido: number;
}
export interface HechosAlmacen {
  candidatos: Candidato[];
  /** Candidatos que no cupieron en este flujo. */
  sobrantes: number;
  /** Candidatos que esperan porque su orden se canceló hace poco. */
  enEspera: number;
}
export interface PedidoAlmacen { prioridad: Prioridad; renglones: { productoId: number; cantidad: number }[] }

const ESQUEMA = {
  type: 'object',
  properties: {
    prioridad: { type: 'string', enum: ['NORMAL', 'ALTA'] },
    cambios: {
      type: 'array',
      items: {
        type: 'object',
        properties: { productoId: { type: 'integer' }, cantidad: { type: 'integer' } },
        required: ['productoId', 'cantidad'],
        additionalProperties: false,
      },
    },
    explicacion: { type: 'string' },
  },
  required: ['prioridad', 'cambios', 'explicacion'],
  additionalProperties: false,
};

const INSTRUCCIONES =
  'Eres el encargado de almacén de una tienda de abarrotes en México y preparas el resurtido. ' +
  'Cada producto trae la cantidad sugerida por las reglas, que ya es válida. ' +
  'En "cambios" pon sólo los productos que quieras cambiar: cantidad 0 lo quita del pedido; si no, un entero ' +
  'entre "minimo" y "sugerido". Si todo está bien, deja "cambios" vacío. ' +
  'En "prioridad" pon ALTA si urge resurtir, o NORMAL.';

@Injectable()
export class AgenteAlmacen implements Agente<Record<string, never>, HechosAlmacen, PedidoAlmacen> {
  readonly departamento = 'ALMACEN' as const;

  constructor(private prisma: PrismaService, private cerebro: CerebroService) {}

  async reunir(_entrada: Record<string, never>, ctx: Contexto): Promise<HechosAlmacen> {
    const { diasEspera = 7, maximoProductos = 50 } = ctx.parametros;
    const [existencias, porLlegar, canceladas] = await Promise.all([
      this.prisma.inventario.findMany({
        where: { almacenId: ctx.almacenId, puntoReorden: { gt: 0 }, producto: { estatus: 'ACTIVO' } },
        include: { producto: { select: { descripcionCorta: true } } },
      }),
      this.prisma.ordenCompraDetalle.findMany({
        where: {
          orden: {
            almacenDestinoId: ctx.almacenId,
            estatus: { in: ['BORRADOR', 'PENDIENTE_APROBACION', 'APROBADA', 'RECIBIDA_PARCIAL'] },
          },
        },
        select: { productoId: true, cantidadOrdenada: true, cantidadRecibida: true },
      }),
      // La orden no guarda cuándo se canceló: vale su última modificación
      this.prisma.ordenCompraDetalle.findMany({
        where: {
          orden: {
            almacenDestinoId: ctx.almacenId,
            estatus: 'CANCELADA',
            creadoPorUsr: { username: 'agente-compras' },
            updatedAt: { gt: new Date(Date.now() - diasEspera * 86_400_000) },
          },
        },
        select: { productoId: true },
      }),
    ]);

    const enCamino = new Map<number, number>();
    for (const d of porLlegar) {
      const falta = Math.max(0, Number(d.cantidadOrdenada) - Number(d.cantidadRecibida));
      enCamino.set(d.productoId, (enCamino.get(d.productoId) ?? 0) + falta);
    }
    const esperando = new Set(canceladas.map((d) => d.productoId));

    const candidatos: Candidato[] = [];
    let enEspera = 0;
    for (const e of existencias) {
      const cifras = {
        actual: Number(e.existenciaActual),
        comprometida: Number(e.existenciaComprometida),
        enCamino: enCamino.get(e.productoId) ?? 0,
        puntoReorden: Number(e.puntoReorden),
      };
      const pedir = faltante({ ...cifras, maxima: Number(e.existenciaMaxima) });
      if (!pedir) continue;
      if (esperando.has(e.productoId)) {
        enEspera++;
        continue;
      }
      candidatos.push({
        productoId: e.productoId,
        descripcion: e.producto.descripcionCorta,
        disponible: cifras.actual - cifras.comprometida,
        enCamino: cifras.enCamino,
        puntoReorden: cifras.puntoReorden,
        ...pedir,
      });
    }
    const cobertura = (x: Candidato) => (x.disponible + x.enCamino) / x.puntoReorden;
    candidatos.sort((a, b) => cobertura(a) - cobertura(b) || a.productoId - b.productoId);
    return { candidatos: candidatos.slice(0, maximoProductos), sobrantes: Math.max(0, candidatos.length - maximoProductos), enEspera };
  }

  async decidir(hechos: HechosAlmacen): Promise<Decision<PedidoAlmacen>> {
    const { candidatos } = hechos;
    const agotados = candidatos.filter((x) => x.disponible <= 0).length;
    const reglas: Decision<PedidoAlmacen> = {
      datos: {
        prioridad: agotados ? 'ALTA' : 'NORMAL',
        renglones: candidatos.map((x) => ({ productoId: x.productoId, cantidad: x.sugerido })),
      },
      explicacion: explicar(hechos, agotados),
      origen: 'REGLAS',
    };
    if (!candidatos.length) return reglas;

    const ia = await this.cerebro.decidir<PedidoAlmacen>({
      instrucciones: INSTRUCCIONES,
      hechos: { prioridadSugerida: reglas.datos.prioridad, productos: candidatos },
      esquema: ESQUEMA,
      validar: (x) => validar(x, candidatos),
    });
    return ia ? { ...ia, origen: 'IA' } : reglas;
  }

  async aplicar(tx: Prisma.TransactionClient, hechos: HechosAlmacen, decision: Decision<PedidoAlmacen>, ctx: Contexto): Promise<Resultado> {
    const { prioridad, renglones } = decision.datos;
    if (!renglones.length) {
      const resumen = hechos.candidatos.length ? 'Se decidió no pedir nada' : 'No hay nada que resurtir';
      return { resumen, salida: { productos: 0 } };
    }
    const folio = (await foliosDeSolicitud(tx))();
    const solicitud = await tx.solicitudCompra.create({
      data: {
        folio,
        sucursalId: ctx.sucursalId,
        solicitanteId: ctx.usuarioId,
        almacenDestinoId: ctx.almacenId,
        fechaSolicitud: aColumna(hoy()),
        estatus: 'PENDIENTE_APROBACION',
        prioridad,
        observaciones: decision.explicacion,
        detalles: { create: renglones.map((r) => ({ productoId: r.productoId, cantidadSolicitada: r.cantidad })) },
      },
    });
    return {
      resumen: `Solicitud ${folio} con ${productos(renglones.length)}, prioridad ${prioridad.toLowerCase()}`,
      salida: { solicitudId: solicitud.id, folio, prioridad, productos: renglones.length },
      siguiente: { destino: 'COMPRAS', entrada: { solicitudId: solicitud.id } },
    };
  }
}

const productos = (n: number) => `${n} ${n === 1 ? 'producto' : 'productos'}`;

function explicar({ candidatos, sobrantes, enEspera }: HechosAlmacen, agotados: number): string {
  const partes = [
    candidatos.length
      ? `${productos(candidatos.length)} en su punto de reorden o abajo, ${agotados} sin existencia disponible`
      : 'Ningún producto por pedir',
  ];
  if (sobrantes) partes.push(`${productos(sobrantes)} más para el siguiente flujo`);
  if (enEspera) partes.push(`${productos(enEspera)} en espera porque su orden se canceló hace poco`);
  return `${partes.join('; ')}.`;
}

/** Aplica los cambios de la IA a lo sugerido, o null si alguno se sale de las opciones. */
function validar(x: any, candidatos: Candidato[]): PedidoAlmacen | null {
  if (!['NORMAL', 'ALTA'].includes(x.prioridad) || !Array.isArray(x.cambios)) return null;
  const cantidades = new Map(candidatos.map((k) => [k.productoId, k.sugerido]));
  const vistos = new Set<number>();
  for (const cambio of x.cambios) {
    const k = candidatos.find((y) => y.productoId === cambio?.productoId);
    if (!k || vistos.has(k.productoId) || !Number.isInteger(cambio.cantidad)) return null;
    if (cambio.cantidad !== 0 && (cambio.cantidad < k.minimo || cambio.cantidad > k.sugerido)) return null;
    vistos.add(k.productoId);
    cantidades.set(k.productoId, cambio.cantidad);
  }
  return {
    prioridad: x.prioridad,
    renglones: [...cantidades].filter(([, cantidad]) => cantidad > 0).map(([productoId, cantidad]) => ({ productoId, cantidad })),
  };
}
