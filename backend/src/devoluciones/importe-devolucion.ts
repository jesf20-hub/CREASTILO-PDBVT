/**
 * Importe de devolver `cantidad` de un renglón de venta. El descuento guardado es el de todo
 * el renglón y se reparte en proporción; el IVA va sobre lo ya descontado, como en la venta.
 * Antes /devoluciones regresaba el precio completo, sin el descuento (Fase 6, ADR-016).
 *
 * `yaDevuelto` es lo que ya se había devuelto del renglón. El importe es lo devuelto hasta
 * ahora menos lo de antes, cada uno al centavo: así devolver de una en una suma exactamente
 * lo que se cobró, y no queda un centavo de deuda por el redondeo de cada parte.
 */
export function importeDevuelto(
  detalle: { cantidad: unknown; precioUnitario: unknown; descuento: unknown; iva: unknown },
  cantidad: number,
  yaDevuelto = 0,
): { subtotal: number; iva: number; total: number } {
  const hasta = acumulado(detalle, yaDevuelto + cantidad);
  const antes = acumulado(detalle, yaDevuelto);
  const subtotal = (hasta.subtotal - antes.subtotal) / 100;
  const iva = (hasta.iva - antes.iva) / 100;
  return { subtotal, iva, total: (hasta.subtotal + hasta.iva - antes.subtotal - antes.iva) / 100 };
}

/** Subtotal e IVA, en centavos enteros, de devolver `cantidad` del renglón desde cero. */
function acumulado(detalle: { cantidad: unknown; precioUnitario: unknown; descuento: unknown; iva: unknown }, cantidad: number) {
  if (cantidad <= 0) return { subtotal: 0, iva: 0 };
  const vendida = Number(detalle.cantidad);
  const descuento = vendida > 0 ? Number(detalle.descuento ?? 0) * (cantidad / vendida) : 0;
  const subtotal = cantidad * Number(detalle.precioUnitario) - descuento;
  return { subtotal: Math.round(subtotal * 100), iva: Math.round(subtotal * (Number(detalle.iva) / 100) * 100) };
}
