/**
 * Filtro avanzado de reportes (Fase 4, ADR-014, del ReportConditions del CRM): campo ·
 * condición · valor, varias combinadas con "todas" o "alguna". Filtra las filas que el
 * reporte ya trajo; lo mismo se ve en pantalla y se exporta.
 */

export type TipoCampo = 'texto' | 'numero' | 'fecha' | 'lista';

export interface Campo {
  label: string;
  tipo: TipoCampo;
  /** Para 'lista': las opciones (se sacan de las filas si no se dan). */
  opciones?: string[];
  dinero?: boolean;
}

export interface Condicion {
  f: string;
  op: Operador;
  v?: string | number | string[] | null;
  v2?: string | number | null;
}

export type Coincidir = 'todas' | 'alguna';
export interface Filtros { condiciones: Condicion[]; coincidir: Coincidir }

export type Operador = 'contiene' | 'no_contiene' | 'empieza' | 'no_empieza' | 'igual' | 'distinto' | 'en' | 'no_en' | 'mayor' | 'menor' | 'entre';

export const MAX_CONDICIONES = 20;

export const OPERADORES: Record<TipoCampo, Operador[]> = {
  texto: ['contiene', 'no_contiene', 'empieza', 'no_empieza', 'igual', 'distinto', 'en', 'no_en'],
  numero: ['mayor', 'menor', 'entre', 'igual', 'distinto'],
  fecha: ['entre', 'igual', 'mayor', 'menor'],
  lista: ['en', 'no_en'],
};

export function etiquetaOperador(op: Operador, tipo: TipoCampo): string {
  if (tipo === 'fecha') {
    return ({ entre: 'entre', igual: 'es el', mayor: 'después del', menor: 'antes del' } as Record<string, string>)[op] ?? op;
  }
  return ({
    contiene: 'contiene', no_contiene: 'no contiene', empieza: 'empieza con', no_empieza: 'no empieza con',
    igual: 'es igual a', distinto: 'es distinto de', en: 'es uno de', no_en: 'no es uno de',
    mayor: 'mayor que', menor: 'menor que', entre: 'entre',
  } as Record<Operador, string>)[op];
}

/** Minúsculas, sin acentos ni espacios de más: "Ñandú  " = "nandu". */
export function plegar(v: unknown): string {
  return String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Día AAAA-MM-DD de la tienda para un instante ISO; una fecha sola se queda igual. */
export function diaTienda(v: unknown, zona = 'America/Chihuahua'): string {
  const s = String(v ?? '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-CA', { timeZone: zona });
}

const lista = (v: Condicion['v']): string[] =>
  (Array.isArray(v) ? v : String(v ?? '').split(',')).map(plegar).filter(Boolean);

const vacio = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && !v.length);

/** Una condición sin valor (o "entre" sin el segundo) no filtra. */
export function completa(c: Condicion, campo?: Campo): boolean {
  if (!campo || !OPERADORES[campo.tipo].includes(c.op) || vacio(c.v)) return false;
  if (c.op === 'entre' && vacio(c.v2)) return false;
  if (campo.tipo === 'numero' && (Number.isNaN(Number(c.v)) || (c.op === 'entre' && Number.isNaN(Number(c.v2))))) return false;
  return true;
}

export function cumple(valor: unknown, c: Condicion, campo: Campo): boolean {
  switch (campo.tipo) {
    case 'numero': {
      const x = Number(valor);
      if (valor === null || valor === undefined || valor === '' || Number.isNaN(x)) return c.op === 'distinto';
      const a = Number(c.v);
      const b = Number(c.v2);
      if (c.op === 'mayor') return x > a;
      if (c.op === 'menor') return x < a;
      if (c.op === 'igual') return Math.abs(x - a) < 0.005;
      if (c.op === 'distinto') return Math.abs(x - a) >= 0.005;
      return x >= Math.min(a, b) && x <= Math.max(a, b);
    }
    case 'fecha': {
      const x = diaTienda(valor);
      if (!x) return false;
      const a = String(c.v);
      const b = String(c.v2 ?? '');
      if (c.op === 'igual') return x === a;
      if (c.op === 'mayor') return x > a;
      if (c.op === 'menor') return x < a;
      return x >= (a < b ? a : b) && x <= (a < b ? b : a);
    }
    default: {
      const x = plegar(valor);
      if (c.op === 'en') return lista(c.v).includes(x);
      if (c.op === 'no_en') return !lista(c.v).includes(x);
      const a = plegar(c.v);
      if (c.op === 'contiene') return x.includes(a);
      if (c.op === 'no_contiene') return !x.includes(a);
      if (c.op === 'empieza') return x.startsWith(a);
      if (c.op === 'no_empieza') return !x.startsWith(a);
      if (c.op === 'igual') return x === a;
      if (c.op === 'distinto') return x !== a;
      return false;
    }
  }
}

/** Las filas que pasan el filtro. Sin condiciones completas, todas. */
export function aplicar<T extends Record<string, any>>(filas: T[], filtros: Filtros | undefined, campos: Record<string, Campo>): T[] {
  const conds = (filtros?.condiciones ?? []).filter((c) => completa(c, campos[c.f])).slice(0, MAX_CONDICIONES);
  if (!conds.length) return filas;
  const prueba = (fila: T) => conds.map((c) => cumple(fila[c.f], c, campos[c.f]));
  return filas.filter((fila) => (filtros!.coincidir === 'alguna' ? prueba(fila).some(Boolean) : prueba(fila).every(Boolean)));
}

/** "Total mayor que $1,000.00" para el chip de arriba de la tabla. */
export function describir(c: Condicion, campo: Campo): string {
  const fmt = (v: unknown) => {
    if (campo.tipo === 'numero' && campo.dinero) return '$' + Number(v).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (campo.tipo === 'fecha') return String(v).split('-').reverse().join('/');
    return String(v);
  };
  const valor = c.op === 'en' || c.op === 'no_en'
    ? (Array.isArray(c.v) ? c.v : String(c.v ?? '').split(',').map((x) => x.trim()).filter(Boolean)).join(', ')
    : c.op === 'entre' ? `${fmt(c.v)} y ${fmt(c.v2)}` : fmt(c.v);
  return `${campo.label} ${etiquetaOperador(c.op, campo.tipo)} ${valor}`;
}

/** Opciones de un campo 'lista' a partir de las filas. */
export function opcionesDe(filas: Record<string, any>[], f: string): string[] {
  return [...new Set(filas.map((r) => String(r[f] ?? '')).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
}
