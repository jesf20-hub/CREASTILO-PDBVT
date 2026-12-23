/**
 * IVA de los renglones de venta y cotización. Cada producto trae su tasa: los abarrotes
 * básicos van al 0 % y el resto al 16 %. El servidor calcula igual (venta-engine).
 */

/** Tasa del producto en por ciento; 16 si no la trae. */
export function tasaIva(producto?: { iva?: unknown } | null): number {
  return producto?.iva != null ? Number(producto.iva) : 16;
}

interface Renglon {
  cantidad: number;
  precioUnitario: number;
  descuento?: number;
  iva?: unknown;
}

/** IVA de los renglones, cada uno a su tasa y después de su descuento (en pesos). */
export function ivaDeRenglones(items: Renglon[]): number {
  return items.reduce((s, i) => s + (i.cantidad * i.precioUnitario - (i.descuento || 0)) * (tasaIva(i) / 100), 0);
}
