import { PrismaClient } from '@prisma/client';
import { esTienda } from '../src/sync/modo';

/**
 * Pone al día los lotes de antes de la Fase 6 (ADR-016). Se puede correr las veces que haga falta:
 * - Los lotes DISPONIBLE que ya no tienen nada pasan a AGOTADO.
 * - Lista, sin tocarlos, los productos cuyos lotes suman más que su existencia (los ajustes
 *   de conteo de antes no movían lotes). Cuántos hay de verdad sólo lo dice un conteo.
 * - En el servidor de una tienda, marca sus lotes y existencias para que suban otra vez: lo que
 *   se movió antes de la Fase 6 no cambió de fecha y la nube puede tener cantidades viejas.
 */
export async function revisarLotes(prisma: PrismaClient) {
  const { count } = await prisma.productoLote.updateMany({
    where: { estatus: 'DISPONIBLE', cantidadActual: { lte: 0 } },
    data: { estatus: 'AGOTADO' },
  });
  let porSubir = 0;
  if (esTienda()) {
    const updatedAt = new Date();
    porSubir = (await prisma.productoLote.updateMany({ data: { updatedAt } })).count
      + (await prisma.inventario.updateMany({ data: { updatedAt } })).count;
  }
  const descuadres = await prisma.$queryRaw<{ producto: string; almacen: string; existencia: number; lotes: number }[]>`
    SELECT p.descripcion_corta AS producto, a.nombre AS almacen,
           COALESCE(i.existencia_actual, 0)::float AS existencia, l.total::float AS lotes
    FROM (SELECT producto_id, almacen_id, SUM(cantidad_actual) AS total FROM producto_lotes
          WHERE cantidad_actual > 0 GROUP BY 1, 2) l
    JOIN productos p ON p.id = l.producto_id
    JOIN almacenes a ON a.id = l.almacen_id
    LEFT JOIN inventario i ON i.producto_id = l.producto_id AND i.almacen_id = l.almacen_id
    WHERE l.total > COALESCE(i.existencia_actual, 0) + 0.00001
    ORDER BY 2, 1`;
  return { agotados: count, porSubir, descuadres };
}

if (require.main === module) {
  const prisma = new PrismaClient();
  revisarLotes(prisma)
    .then((r) => {
      console.log(`Lotes vacíos pasados a AGOTADO: ${r.agotados}`);
      if (r.porSubir) console.log(`Lotes y existencias marcados para subir a la nube: ${r.porSubir}`);
      console.log(`Productos con más en lotes que en existencia: ${r.descuadres.length}`);
      if (r.descuadres.length) console.table(r.descuadres);
    })
    .catch((e) => { console.error(e); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
}
