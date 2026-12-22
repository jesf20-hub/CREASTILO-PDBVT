import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/**
 * Resuelve el motivo de una operación: uno del catálogo (del tipo pedido) más una
 * nota opcional, o solo texto libre. Con `obligatorio`, exige al menos uno de los dos.
 */
export async function resolverMotivo(
  db: Pick<Prisma.TransactionClient, 'motivo'>,
  tipo: string,
  motivoId?: number | null,
  nota?: string | null,
  obligatorio = true,
): Promise<{ id: number | null; texto: string | null; evitable: boolean | null }> {
  const extra = nota?.trim() || '';
  if (!motivoId) {
    if (obligatorio && !extra) throw new BadRequestException('Indica el motivo');
    return { id: null, texto: extra || null, evitable: null };
  }
  const m = await db.motivo.findFirst({ where: { id: motivoId, tipo, activo: true } });
  if (!m) throw new BadRequestException('Motivo no válido');
  return { id: m.id, texto: extra ? `${m.descripcion}: ${extra}` : m.descripcion, evitable: m.evitable };
}

/**
 * Motivo activo del catálogo por su código fijo (p. ej. MERMA "caducado"), o null si no
 * existe o lo desactivaron; quien llama decide si entonces pide el motivo (ADR-015).
 */
export function motivoPorCodigo(db: Pick<Prisma.TransactionClient, 'motivo'>, tipo: string, codigo: string) {
  return db.motivo.findFirst({ where: { tipo, codigo, activo: true } });
}
