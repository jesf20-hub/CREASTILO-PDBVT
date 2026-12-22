/**
 * Lectura del peso que manda una báscula por el puerto serie.
 *
 * Cada marca manda su propio texto. Los que cubre:
 *  - Torrey (L-EQ, PCR, EQB) al pedirle "P":   "   2.505 kg"  o  "2.505"
 *  - Formato ST/US (muchas básculas chinas, CAS, Rhino): "ST,GS,+002.505,kg"  "US,GS,+000.120kg"
 *  - Con signo y unidad pegada: "+0002.505kg", "-0.010 kg"
 *  - En gramos o libras: "2505 g", "5.52 lb"  (se pasan a kilos)
 * "US" (inestable), "?" o "M" (en movimiento) marcan el peso como no estable.
 */
export interface Lectura {
  kilos: number;
  estable: boolean;
}

const LIBRA = 0.45359237;

export function parsePeso(linea: string): Lectura | null {
  const texto = String(linea ?? '').trim();
  if (!texto) return null;
  const m = texto.match(/([+-]?)\s*(\d+(?:[.,]\d+)?)\s*(kg|g|lb|oz)?\b/i);
  if (!m) return null;
  let valor = Number(m[2].replace(',', '.'));
  if (!Number.isFinite(valor)) return null;
  if (m[1] === '-') valor = -valor;
  const unidad = (m[3] || 'kg').toLowerCase();
  if (unidad === 'g') valor /= 1000;
  else if (unidad === 'lb') valor *= LIBRA;
  else if (unidad === 'oz') valor *= LIBRA / 16;

  const mayus = texto.toUpperCase();
  const inestable = /(^|[^A-Z])US([^A-Z]|$)/.test(mayus) || mayus.includes('?') || /(^|[^A-Z])M([^A-Z]|$)/.test(mayus.replace(/KG|LB|OZ/g, ''));
  return { kilos: Math.round(valor * 1000) / 1000, estable: !inestable };
}

/**
 * Simulador para probar la caja sin báscula: sube hacia el peso pedido unos pasos
 * (inestable) y luego se queda fijo (estable). Devuelve la función para detenerlo.
 */
export function simularBascula(kilos: number, onLectura: (l: Lectura) => void, pasoMs = 250): () => void {
  let i = 0;
  const pasos = 4;
  const t = setInterval(() => {
    i++;
    if (i <= pasos) onLectura({ kilos: Math.round((kilos * i) / (pasos + 1) * 1000) / 1000, estable: false });
    else onLectura({ kilos, estable: true });
  }, pasoMs);
  return () => clearInterval(t);
}
