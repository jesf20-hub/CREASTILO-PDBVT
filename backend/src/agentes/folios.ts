import { Prisma } from '@prisma/client';
import { hoy } from '../common/utils/fechas';

// Folios de lo que crean los agentes (ADR-017), con los formatos de la captura manual.

/**
 * Aparta el folio para esta transacción y da el siguiente. Dos agentes no toman el mismo; si
 * choca con una captura manual (P2002), la tarea se reintenta completa.
 */
async function seguir(
  tx: Prisma.TransactionClient,
  prefijo: string,
  digitos: number,
  usados: (prefijo: string) => Promise<{ folio: string }[]>,
): Promise<() => string> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('folio-agentes'))`;
  // El mayor como número: como texto, SOL-2026-9999 le ganaría a SOL-2026-10000
  const numeros = (await usados(prefijo)).map((x) => Number(x.folio.slice(prefijo.length))).filter(Number.isInteger);
  let ultimo = numeros.reduce((a, b) => Math.max(a, b), 0);
  return () => `${prefijo}${String(++ultimo).padStart(digitos, '0')}`;
}

/** SOL-AAAA-NNNN */
export function foliosDeSolicitud(tx: Prisma.TransactionClient) {
  return seguir(tx, `SOL-${hoy().slice(0, 4)}-`, 4, (prefijo) =>
    tx.solicitudCompra.findMany({ where: { folio: { startsWith: prefijo } }, select: { folio: true } }));
}

/** OC-AAAAMM-NNNNNN */
export function foliosDeOrden(tx: Prisma.TransactionClient) {
  return seguir(tx, `OC-${hoy().slice(0, 7).replace('-', '')}-`, 6, (prefijo) =>
    tx.ordenCompra.findMany({ where: { folio: { startsWith: prefijo } }, select: { folio: true } }));
}
