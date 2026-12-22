/**
 * Fechas de negocio. El servidor guarda instantes en UTC; el día del negocio es el de
 * la tienda (TZ_NEGOCIO, por defecto America/Chihuahua). Las columnas @db.Date se
 * guardan como medianoche UTC de ese día.
 */
const zona = () => process.env.TZ_NEGOCIO || 'America/Chihuahua';

/** AAAA-MM-DD de hoy en la zona de la tienda. */
export function hoy(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: zona() });
}

/** AAAA-MM-DD del día de negocio en que cae un instante. */
export function diaDeNegocio(instante: Date): string {
  return instante.toLocaleDateString('en-CA', { timeZone: zona() });
}

/** AAAA-MM-DD de una columna @db.Date. */
export function diaDeColumna(fecha: Date): string {
  return fecha.toISOString().slice(0, 10);
}

/** Valor para una columna @db.Date (o para una fecha guardada como medianoche UTC). */
export function aColumna(dia: string): Date {
  return new Date(`${dia}T00:00:00.000Z`);
}

export function sumarDias(dia: string, n: number): string {
  const d = aColumna(dia);
  d.setUTCDate(d.getUTCDate() + n);
  return diaDeColumna(d);
}

export function esDia(valor: unknown): valor is string {
  return typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor) && !Number.isNaN(aColumna(valor).getTime());
}

/** Días del rango [desde, hasta], ambos incluidos. */
export function diasEntre(desde: string, hasta: string): string[] {
  const out: string[] = [];
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) out.push(d);
  return out;
}

/**
 * Límites en UTC que cubren con holgura los días [desde, hasta] para columnas de
 * instante; después se filtra con diaDeNegocio().
 */
export function holgura(desde: string, hasta: string) {
  return { gte: aColumna(sumarDias(desde, -1)), lt: aColumna(sumarDias(hasta, 2)) };
}

/** Instante (UTC) en que empieza el día de negocio `dia` en la zona de la tienda. */
export function inicioDelDia(dia: string): Date {
  const utc = aColumna(dia);
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: zona(), hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(utc);
  const n = (t: string) => Number(partes.find((x) => x.type === t)?.value);
  const local = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'));
  return new Date(utc.getTime() - (local - utc.getTime()));
}

/** Pesos → centavos enteros (todas las sumas de dinero se hacen en centavos). */
export function c(valor: unknown): number {
  return Math.round(Number(valor ?? 0) * 100);
}

/** Centavos → pesos. */
export function p(centavos: number): number {
  return centavos / 100;
}
