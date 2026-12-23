import { BadRequestException } from '@nestjs/common';
import { c, p } from '../common/utils/fechas';
import { esTienda, rangoIds, sucursalDeId } from './modo';

/**
 * Crédito compartido entre sucursales (ADR-019). Cada cuenta por cobrar es de quien hizo
 * la venta: la tienda la sube al principal y el principal suma el saldo del cliente de
 * todas las sucursales. A cada tienda le baja lo que el cliente debe fuera de ella; la
 * tienda le suma lo que deben sus propias cuentas.
 */

/** Lo que una cuenta cuenta en el saldo del cliente, en centavos. Cancelada no cuenta. */
export function saldoEfectivo(cta: { estatus?: string | null; saldoPendiente?: unknown } | null | undefined): number {
  if (!cta || cta.estatus === 'CANCELADA') return 0;
  return c(cta.saldoPendiente);
}

/** En el principal: la sucursal de la tienda dueña de esa venta o cuenta; null si es del principal. */
export function cuentaDeOtraTienda(id: number): number | null {
  return esTienda() ? null : sucursalDeId(id);
}

/** En el principal, rechaza mover una cuenta de una tienda: la tienda es la dueña. */
export function noEsDeOtraTienda(id: number, que: string): void {
  const s = cuentaDeOtraTienda(id);
  if (s) throw new BadRequestException(`Es de la tienda de la sucursal ${s}: ${que} se hace en esa tienda.`);
}

/** Filtro de las cuentas de una sucursal que cuentan en el saldo. */
export function cuentasDe(sucursalId: number, clienteIds: number[]) {
  const { desde, hasta } = rangoIds(sucursalId);
  return { clienteId: { in: clienteIds }, id: { gte: desde, lt: hasta }, estatus: { not: 'CANCELADA' } };
}

/** Suma de saldoPendiente por cliente, en centavos. */
export async function sumaPorCliente(db: any, sucursalId: number, clienteIds: number[]): Promise<Map<number, number>> {
  if (!clienteIds.length) return new Map();
  const filas: any[] = await db.cuentaCobrar.groupBy({
    by: ['clienteId'], where: cuentasDe(sucursalId, clienteIds), _sum: { saldoPendiente: true },
  });
  return new Map(filas.map((f) => [f.clienteId, c(f._sum?.saldoPendiente)]));
}

/** En el principal: a cada cliente de la bajada le pone lo que debe fuera de esa tienda (pesos). */
export async function conSaldoFuera(db: any, sucursalId: number, filas: any[]): Promise<any[]> {
  const suyas = await sumaPorCliente(db, sucursalId, filas.map((f) => f.id));
  return filas.map((f) => ({ ...f, saldoFuera: p(c(f.saldoActual) - (suyas.get(f.id) ?? 0)) }));
}

/**
 * En la tienda: saldo = lo de fuera + lo que deben sus cuentas. Bloquea antes los clientes:
 * una venta a crédito simultánea espera y su aumento no se pierde. Con SQL directo para no
 * mover updatedAt (si no, el cliente volvería a subir en cada ciclo).
 */
export async function fijarSaldosTienda(db: any, sucursalId: number, fuera: { id: number; saldoFuera: number }[]): Promise<void> {
  if (!fuera.length) return;
  const ids = fuera.map((f) => f.id);
  await db.$queryRawUnsafe(`SELECT "id" FROM "clientes" WHERE "id" = ANY($1::int[]) ORDER BY "id" FOR UPDATE`, ids);
  const suyas = await sumaPorCliente(db, sucursalId, ids);
  for (const f of fuera) {
    await db.$executeRawUnsafe(`UPDATE "clientes" SET "saldo_actual" = $2 WHERE "id" = $1`, f.id, p(c(f.saldoFuera) + (suyas.get(f.id) ?? 0)));
  }
}
