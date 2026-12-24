import { Prisma } from '@prisma/client';
import { c, p } from '../common/utils/fechas';
import { noEsDeOtraTienda } from '../sync/credito-compartido';

/**
 * Venta a crédito: la devolución baja primero lo que el cliente todavía debe de esa venta;
 * sólo lo que pase de ese saldo se le regresa (ADR-013). La usan /devoluciones y la caja:
 * antes la caja no tocaba la cuenta por cobrar y el cliente seguía debiendo lo devuelto
 * (Fase 6, ADR-016). Recibe y devuelve centavos: lo que se aplicó al saldo.
 */
export async function aplicarDevolucionACredito(
  tx: Prisma.TransactionClient,
  venta: { id: number; tipoVenta: string; clienteId: number | null },
  totalCentavos: number,
): Promise<number> {
  if (venta.tipoVenta !== 'CREDITO' || !venta.clienteId) return 0;
  noEsDeOtraTienda(venta.id, 'la devolución de una venta a crédito');
  // Un abono simultáneo esperaría aquí; sin el bloqueo los dos leían el mismo saldo.
  await tx.$queryRawUnsafe(
    `SELECT "id" FROM "cuentas_cobrar" WHERE "venta_id" = $1 ORDER BY "id" FOR UPDATE`,
    venta.id,
  );
  const cuentas = await tx.cuentaCobrar.findMany({
    where: { ventaId: venta.id, saldoPendiente: { gt: 0 }, estatus: { notIn: ['CANCELADA', 'PAGADA_TOTAL'] } },
    orderBy: { id: 'asc' },
  });
  let aplicado = 0;
  for (const cta of cuentas) {
    const baja = Math.min(c(cta.saldoPendiente), totalCentavos - aplicado);
    if (baja <= 0) break;
    const nuevo = c(cta.saldoPendiente) - baja;
    await tx.cuentaCobrar.update({
      where: { id: cta.id },
      data: { saldoPendiente: p(nuevo), estatus: nuevo === 0 ? 'PAGADA_TOTAL' : 'PAGADA_PARCIAL' },
    });
    aplicado += baja;
  }
  if (aplicado > 0) {
    await tx.cliente.update({ where: { id: venta.clienteId }, data: { saldoActual: { decrement: p(aplicado) } } });
  }
  return aplicado;
}
