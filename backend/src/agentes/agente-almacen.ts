import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { aColumna, hoy } from '../common/utils/fechas';
import { PrismaService } from '../prisma/prisma.service';
import { CerebroService } from './cerebro.service';
import { foliosDeSolicitud } from './folios';
import { buscarFaltantes, Faltante } from './resurtido';
import { Agente, Contexto, Decision, Resultado, USUARIO_ALMACEN, USUARIO_COMPRAS } from './tipos';

// Agente de Almacén (ADR-017): detecta lo que falta y lo pide a Compras en una solicitud.

type Prioridad = 'NORMAL' | 'ALTA';

export interface HechosAlmacen {
  candidatos: Faltante[];
  /** Candidatos que no cupieron en este flujo. */
  sobrantes: number;
  /** Faltan, pero esperan porque su compra se rechazó hace poco. */
  enEspera: number;
  /** Faltarían si no vinieran ya en camino. */
  enCamino: number;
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
    const hace = { gt: new Date(Date.now() - diasEspera * 86_400_000) };
    const [{ faltantes, cubiertos }, canceladas, rechazadas] = await Promise.all([
      buscarFaltantes(this.prisma, ctx.almacenId),
      // La orden no guardó cuándo se canceló: vale su última modificación
      this.prisma.ordenCompraDetalle.findMany({
        where: {
          orden: { almacenDestinoId: ctx.almacenId, estatus: 'CANCELADA', creadoPorUsr: { username: USUARIO_COMPRAS }, updatedAt: hace },
        },
        select: { productoId: true },
      }),
      // Rechazada en Requisiciones antes de tener órdenes; si las tuvo, cuentan ellas. Las que
      // cancelan los agentes quedan CANCELADA y no hacen esperar.
      this.prisma.solicitudCompraDetalle.findMany({
        where: {
          solicitud: {
            almacenDestinoId: ctx.almacenId, estatus: 'RECHAZADA', solicitante: { username: USUARIO_ALMACEN }, updatedAt: hace, ordenesCompra: { none: {} },
          },
        },
        select: { productoId: true },
      }),
    ]);

    const esperando = new Set([...canceladas, ...rechazadas].map((d) => d.productoId));
    const candidatos = faltantes.filter((x) => !esperando.has(x.productoId));
    const enEspera = faltantes.length - candidatos.length;
    const cobertura = (x: Faltante) => (x.disponible + x.enCamino) / x.puntoReorden;
    candidatos.sort((a, b) => cobertura(a) - cobertura(b) || a.productoId - b.productoId);
    return { candidatos: candidatos.slice(0, maximoProductos), sobrantes: Math.max(0, candidatos.length - maximoProductos), enEspera, enCamino: cubiertos };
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
      const yaAtendidos = sinPedir(hechos);
      const sinCandidatos = yaAtendidos.length ? `Nada nuevo que pedir: ${yaAtendidos.join('; ')}` : 'No hay nada que resurtir';
      return { resumen: hechos.candidatos.length ? 'Se decidió no pedir nada' : sinCandidatos, salida: { productos: 0 } };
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

/** Lo que falta en el estante y no se pide otra vez. */
function sinPedir({ enCamino, enEspera }: HechosAlmacen): string[] {
  return [
    enCamino && `${productos(enCamino)} ya ${enCamino === 1 ? 'viene' : 'vienen'} en camino`,
    enEspera && `${productos(enEspera)} en espera porque su compra se rechazó hace poco`,
  ].filter(Boolean) as string[];
}

function explicar(hechos: HechosAlmacen, agotados: number): string {
  const { candidatos, sobrantes } = hechos;
  const partes = [
    candidatos.length
      ? `${productos(candidatos.length)} en su punto de reorden o abajo, ${agotados} sin existencia disponible`
      : 'Ningún producto por pedir',
  ];
  if (sobrantes) partes.push(`${productos(sobrantes)} más para el siguiente flujo`);
  return `${[...partes, ...sinPedir(hechos)].join('; ')}.`;
}

/** Aplica los cambios de la IA a lo sugerido, o null si alguno se sale de las opciones. */
function validar(x: any, candidatos: Faltante[]): PedidoAlmacen | null {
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
