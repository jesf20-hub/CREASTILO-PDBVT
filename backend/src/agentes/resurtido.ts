import { Prisma } from '@prisma/client';
import { faltante } from './calculos';

// Qué falta en un almacén (ADR-017). Lo usa Almacén para pedir y Compras para no repetir lo que
// se compró o llegó desde entonces.

export interface Faltante {
  productoId: number;
  descripcion: string;
  /** Existencia actual menos la comprometida. */
  disponible: number;
  enCamino: number;
  puntoReorden: number;
  minimo: number;
  sugerido: number;
}

/**
 * Los productos por pedir, contando lo que falta por recibir de las órdenes abiertas. Las
 * solicitudes no cuentan como en camino. `cubiertos` son los que faltarían si no viniera nada.
 */
export async function buscarFaltantes(
  db: Pick<Prisma.TransactionClient, 'inventario' | 'ordenCompraDetalle'>,
  almacenId: number,
  productoIds?: number[],
): Promise<{ faltantes: Faltante[]; cubiertos: number }> {
  const deEstos = productoIds ? { productoId: { in: productoIds } } : {};
  const [existencias, porLlegar] = await Promise.all([
    db.inventario.findMany({
      where: { almacenId, puntoReorden: { gt: 0 }, producto: { estatus: 'ACTIVO', esCompuesto: false }, ...deEstos },
      include: { producto: { select: { descripcionCorta: true } } },
    }),
    db.ordenCompraDetalle.findMany({
      where: {
        orden: { almacenDestinoId: almacenId, estatus: { in: ['BORRADOR', 'PENDIENTE_APROBACION', 'APROBADA', 'RECIBIDA_PARCIAL'] } },
        ...deEstos,
      },
      select: { productoId: true, cantidadOrdenada: true, cantidadRecibida: true },
    }),
  ]);

  const enCamino = new Map<number, number>();
  for (const d of porLlegar) {
    const falta = Math.max(0, Number(d.cantidadOrdenada) - Number(d.cantidadRecibida));
    enCamino.set(d.productoId, (enCamino.get(d.productoId) ?? 0) + falta);
  }

  const faltantes: Faltante[] = [];
  let cubiertos = 0;
  for (const e of existencias) {
    const cifras = {
      actual: Number(e.existenciaActual),
      comprometida: Number(e.existenciaComprometida),
      enCamino: enCamino.get(e.productoId) ?? 0,
      puntoReorden: Number(e.puntoReorden),
      maxima: Number(e.existenciaMaxima),
    };
    const pedir = faltante(cifras);
    if (!pedir) {
      if (faltante({ ...cifras, enCamino: 0 })) cubiertos++;
      continue;
    }
    faltantes.push({
      productoId: e.productoId,
      descripcion: e.producto.descripcionCorta,
      disponible: cifras.actual - cifras.comprometida,
      enCamino: cifras.enCamino,
      puntoReorden: cifras.puntoReorden,
      ...pedir,
    });
  }
  return { faltantes, cubiertos };
}
