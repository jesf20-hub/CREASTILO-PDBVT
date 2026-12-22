/**
 * Código de barras Code 128 en SVG, sin librerías ni internet: las etiquetas de anaquel
 * se imprimen igual en una tienda sin conexión. Usa el juego C (pares de dígitos) cuando
 * el código es numérico y el juego B para todo lo demás (ASCII 32–126).
 */
const PATRONES = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];
export const PATRONES_CODE128 = PATRONES;

const INICIO_B = 104;
const INICIO_C = 105;
const CAMBIO_A_B = 100;
const FIN = 106;

/** Los valores (símbolos) del código, con inicio, dígito verificador y fin. */
export function simbolosCode128(texto: string): number[] {
  const t = String(texto ?? '');
  if (!t) throw new Error('Código vacío');
  for (const ch of t) {
    const c = ch.charCodeAt(0);
    if (c < 32 || c > 126) throw new Error(`Carácter no permitido en Code 128: ${ch}`);
  }
  const valores: number[] = [];
  if (/^\d{4,}$/.test(t)) {
    const pares = t.length - (t.length % 2);
    valores.push(INICIO_C);
    for (let i = 0; i < pares; i += 2) valores.push(Number(t.slice(i, i + 2)));
    if (pares < t.length) {
      valores.push(CAMBIO_A_B);
      valores.push(t.charCodeAt(pares) - 32);
    }
  } else {
    valores.push(INICIO_B);
    for (const ch of t) valores.push(ch.charCodeAt(0) - 32);
  }
  let suma = valores[0];
  for (let i = 1; i < valores.length; i++) suma += valores[i] * i;
  valores.push(suma % 103);
  valores.push(FIN);
  return valores;
}

/** Anchos alternados barra/espacio en módulos, con 10 módulos de margen a cada lado. */
export function modulosCode128(texto: string): number[] {
  return simbolosCode128(texto).flatMap((v) => PATRONES[v].split('').map(Number));
}

/** SVG del código. `alto` en módulos; el ancho total sale de la cantidad de módulos. */
export function svgCode128(texto: string, o: { alto?: number; margen?: number } = {}): string {
  const anchos = modulosCode128(texto);
  const margen = o.margen ?? 10;
  const alto = o.alto ?? 50;
  let x = margen;
  const barras: string[] = [];
  anchos.forEach((w, i) => {
    if (i % 2 === 0) barras.push(`<rect x="${x}" y="0" width="${w}" height="${alto}"/>`);
    x += w;
  });
  const total = x + margen;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${alto}" preserveAspectRatio="none" shape-rendering="crispEdges"><g fill="#000">${barras.join('')}</g></svg>`;
}
