/**
 * Etiquetas que imprime la báscula (Torrey u otra) para lo que se vende por peso: un
 * EAN-13 del rango interno 20–29 (Fase 4, ADR-014, del ScaleLabel del CRM).
 *
 *     2 X PPPPP VVVVV C      (PLU de 5 dígitos, lo más común)
 *     | | |     |     dígito verificador
 *     | | |     valor: peso en gramos o precio en centavos (según la configuración)
 *     | | PLU: el código del producto en la báscula (= su código en el ERP)
 *     | cualquier dígito (20–29)
 *
 * Cada báscula reparte distinto los 10 dígitos de en medio: PLU de 4, 5 o 6 y el valor
 * ocupa el resto.
 */
export type ModoEtiqueta = 'NO' | 'PESO' | 'PRECIO';
export const MODOS_ETIQUETA: ModoEtiqueta[] = ['NO', 'PESO', 'PRECIO'];
export const DIGITOS_PLU = [4, 5, 6];

export interface Etiqueta { plu: string; valor: number; modo: ModoEtiqueta }

export function digitoVerificador(doce: string): number {
  let suma = 0;
  for (let i = 0; i < 12; i++) suma += Number(doce[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (suma % 10)) % 10;
}

export function leerEtiqueta(codigo: string, modo: ModoEtiqueta, digitosPlu = 5): Etiqueta | null {
  const c = String(codigo ?? '').trim();
  const d = DIGITOS_PLU.includes(digitosPlu) ? digitosPlu : 5;
  if (modo === 'NO' || !/^2\d{12}$/.test(c) || digitoVerificador(c) !== Number(c[12])) return null;
  return { plu: c.slice(2, 2 + d), valor: Number(c.slice(2 + d, 12)), modo };
}

/** Arma una etiqueta (pruebas y para imprimir una a mano). */
export function armarEtiqueta(plu: string, valor: number, prefijo = '20', digitosPlu = 5): string {
  const cuerpo = prefijo + plu.padStart(digitosPlu, '0') + String(Math.round(valor)).padStart(10 - digitosPlu, '0');
  return cuerpo + digitoVerificador(cuerpo);
}

/** Kilos de la etiqueta: el peso, o el precio entre el precio por kilo. */
export function kilosDeEtiqueta(e: Etiqueta, precioPorKilo: number): number {
  if (e.modo === 'PESO') return Math.round(e.valor) / 1000;
  return precioPorKilo > 0 ? Math.round((e.valor / 100 / precioPorKilo) * 1000) / 1000 : 0;
}

/** "00421" en la etiqueta es el producto "421" o, literal, "00421". */
export function candidatosPlu(plu: string): string[] {
  return [...new Set([plu, plu.replace(/^0+/, '') || '0'])];
}
