import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { InventarioLotesService } from '../common/services/inventario-lotes.service';
import { registrarMerma } from '../mermas/mermas.service';
import { Regreso } from '../sales/inventario-venta';

type Tx = Prisma.TransactionClient;

export const CONDICIONES = ['REVENDIBLE', 'MERMA'] as const;
export type Condicion = (typeof CONDICIONES)[number];

/** Normaliza la condición de un renglón devuelto; MERMA exige su motivo. */
export function condicionDe(item: { condicion?: string | null; motivoMermaId?: number | null }): Condicion {
  const c = (item.condicion ?? 'REVENDIBLE').toUpperCase();
  if (c !== 'REVENDIBLE' && c !== 'MERMA') throw new BadRequestException(`Condición no válida: ${item.condicion}`);
  if (c === 'MERMA' && !item.motivoMermaId) throw new BadRequestException('Indica el motivo de la merma del producto que no se puede revender');
  return c;
}

/**
 * Lo devuelto que no se puede revender (Fase 5, ADR-015, como el CRM): regresó al
 * inventario y en el mismo acto se da de baja como merma, de los mismos lotes y al
 * mismo costo. Así la pérdida aparece en el reporte de mermas y en la utilidad real
 * en vez de quedarse como existencia que nadie va a vender. Un paquete deja una merma
 * por componente.
 */
export async function darDeBajaLoDevuelto(
  tx: Tx,
  lotes: InventarioLotesService,
  a: { regresos: Regreso[]; almacenId: number; motivoMermaId: number; usuarioId: number; devolucionDetalleId: number; nota: string },
) {
  const mermas = [];
  for (const r of a.regresos) {
    mermas.push(
      await registrarMerma(tx, lotes, {
        productoId: r.productoId,
        almacenId: a.almacenId,
        cantidad: r.cantidad,
        motivoId: a.motivoMermaId,
        notas: a.nota,
        usuarioId: a.usuarioId,
        deLotes: [{ loteId: r.loteId, cantidad: r.cantidad, costo: r.costo }],
        origenTipo: 'DEVOLUCION',
        origenId: a.devolucionDetalleId,
      }),
    );
  }
  return mermas;
}
