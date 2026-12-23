import { Prisma } from '@prisma/client';

type Tx = Pick<Prisma.TransactionClient, '$executeRawUnsafe'>;

/**
 * Hora actual para una columna updated_at en SQL directo. Prisma guarda UTC en columnas sin
 * zona; NOW() a secas pondría la hora local de Postgres. La tienda sube lotes y existencias
 * por esa fecha: antes el SQL directo no la movía y la nube se quedaba con cantidades viejas
 * (Fase 6, ADR-016).
 */
export const AHORA_UTC = `(NOW() AT TIME ZONE 'UTC')`;

/** Descuenta de un lote; el que se vacía queda AGOTADO (antes seguía DISPONIBLE sin nada). */
export async function sacarDeLote(tx: Tx, loteId: number, cantidad: number): Promise<void> {
  await tx.$executeRawUnsafe(
    `UPDATE "producto_lotes" SET "cantidad_actual" = "cantidad_actual" - $1,
       "estatus" = CASE WHEN "estatus" = 'DISPONIBLE' AND "cantidad_actual" - $1 <= 0.00001 THEN 'AGOTADO' ELSE "estatus" END,
       "updated_at" = ${AHORA_UTC} WHERE "id" = $2`,
    cantidad, loteId,
  );
}

/** Regresa mercancía a su lote; si estaba AGOTADO vuelve a DISPONIBLE para que se pueda vender. */
export async function regresarALote(tx: Tx, loteId: number, cantidad: number): Promise<void> {
  await tx.$executeRawUnsafe(
    `UPDATE "producto_lotes" SET "cantidad_actual" = "cantidad_actual" + $1,
       "estatus" = CASE WHEN "estatus" = 'AGOTADO' THEN 'DISPONIBLE' ELSE "estatus" END,
       "updated_at" = ${AHORA_UTC} WHERE "id" = $2`,
    cantidad, loteId,
  );
}
