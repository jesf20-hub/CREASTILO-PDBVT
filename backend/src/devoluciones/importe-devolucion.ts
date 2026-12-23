/**
 * Importe de devolver `cantidad` de un renglón de venta. El descuento guardado es el de todo
 * el renglón y se reparte en proporción; el IVA va sobre lo ya descontado, como en la venta.
 * Antes /devoluciones regresaba el precio completo, sin el descuento (Fase 6, ADR-016).
 */
export function importeDevuelto(
  detalle: { cantidad: unknown; precioUnitario: unknown; descuento: unknown; iva: unknown },
  cantidad: number,
): { subtotal: number; iva: number; total: number } {
  const vendida = Number(detalle.cantidad);
  const descuento = vendida > 0 ? Number(detalle.descuento ?? 0) * (cantidad / vendida) : 0;
  const subtotal = cantidad * Number(detalle.precioUnitario) - descuento;
  const iva = subtotal * (Number(detalle.iva) / 100);
  return { subtotal, iva, total: subtotal + iva };
}
