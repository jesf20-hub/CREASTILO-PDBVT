import { Prisma } from '@prisma/client';
import { Dictamen } from './tipos';

// Reglas puras de los agentes (ADR-017): deciden sin IA y ponen los límites cuando la hay.

/** Quita el ruido de punto flotante (0.1 + 0.2 − 0.3) antes de comparar o redondear. */
const limpiar = (n: number) => Math.round(n * 1e6) / 1e6;

/**
 * Cuánto pedir de un producto, en unidades enteras, o null si no hace falta.
 * `minimo` es lo menos que deja la existencia proyectada arriba del punto de reorden.
 */
export function faltante(i: { actual: number; comprometida: number; enCamino: number; puntoReorden: number; maxima: number }): { minimo: number; sugerido: number } | null {
  if (i.puntoReorden <= 0) return null;
  const proyectada = i.actual - i.comprometida + i.enCamino;
  const hastaReorden = limpiar(i.puntoReorden - proyectada);
  if (hastaReorden < 0) return null;
  const minimo = Math.floor(hastaReorden) + 1;
  const objetivo = i.maxima >= i.puntoReorden ? i.maxima : 2 * i.puntoReorden;
  const sugerido = Math.ceil(limpiar(objetivo - proyectada));
  return { minimo, sugerido: Math.max(sugerido, minimo) };
}

/** Dictamen de Finanzas sobre una compra. Todas las cifras van en centavos. */
export function dictaminar(i: { disponible: number; total: number; reserva: number; hayBancos: boolean }): Dictamen {
  // Sin cuentas bancarias capturadas no se sabe cuánto hay: ni favorable ni desfavorable
  if (!i.hayBancos) return 'CON_RESERVA';
  const queda = i.disponible - i.total;
  if (queda < 0) return 'DESFAVORABLE';
  return queda >= i.reserva ? 'FAVORABLE' : 'CON_RESERVA';
}

const DUREZA: Record<Dictamen, number> = { FAVORABLE: 0, CON_RESERVA: 1, DESFAVORABLE: 2 };

/** La IA puede endurecer un dictamen, nunca suavizarlo. */
export function masEstricto(a: Dictamen, b: Dictamen): Dictamen {
  return DUREZA[b] > DUREZA[a] ? b : a;
}

/**
 * Importe de un renglón de compra, en centavos. Subtotal e IVA se redondean por renglón, para
 * que una orden sume exactamente sus renglones. En decimal: en punto flotante 1.005 da 1.00.
 */
export function importe(cantidad: number, costoUnitario: number, tasaIva: number): { subtotal: number; iva: number } {
  const subtotal = new Prisma.Decimal(cantidad).mul(costoUnitario).mul(100).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP);
  const iva = subtotal.mul(tasaIva).div(100).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP);
  return { subtotal: subtotal.toNumber(), iva: iva.toNumber() };
}
