/**
 * Modo del servidor (Fase 4, ADR-014).
 *
 * - NUBE (por omisión): el servidor principal, el de siempre.
 * - TIENDA: el servidor local de una sucursal. Vende sin internet y se sincroniza con
 *   el principal cuando hay conexión. Necesita ERP_SUCURSAL_ID, ERP_NUBE_URL y
 *   ERP_SYNC_TOKEN.
 */
export type ModoServidor = 'NUBE' | 'TIENDA';

/** Tamaño del rango de ids que cada tienda usa para lo que crea (10 millones). */
export const TAMANO_RANGO = 10_000_000;
const TECHO = 2_000_000_000;

export function modoServidor(): ModoServidor {
  return (process.env.ERP_MODO || '').trim().toUpperCase() === 'TIENDA' ? 'TIENDA' : 'NUBE';
}

export function esTienda(): boolean {
  return modoServidor() === 'TIENDA';
}

/** Sucursal de este servidor en modo TIENDA; null en modo NUBE. */
export function sucursalDeTienda(): number | null {
  if (!esTienda()) return null;
  const n = parseInt(process.env.ERP_SUCURSAL_ID || '', 10);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * Rango de ids de una tienda: [desde, hasta). Las filas que crea la tienda caen ahí,
 * así no chocan con las del principal (ids bajos) ni con las de otra tienda.
 * Sucursal 1 → 1 990 000 000 … 1 999 999 999; sucursal 2 → 1 980 000 000 …
 */
export function rangoIds(sucursalId: number): { desde: number; hasta: number } {
  if (!Number.isInteger(sucursalId) || sucursalId < 1 || sucursalId > 150) {
    throw new Error(`Sucursal fuera de rango para la sincronización: ${sucursalId}`);
  }
  const desde = TECHO - sucursalId * TAMANO_RANGO;
  return { desde, hasta: desde + TAMANO_RANGO };
}

/** Sucursal de la tienda cuyo rango contiene el id; null si es un id del principal. */
export function sucursalDeId(id: number): number | null {
  if (!Number.isInteger(id) || id >= TECHO || id < TECHO - 150 * TAMANO_RANGO) return null;
  return Math.ceil((TECHO - id) / TAMANO_RANGO);
}

export function enRango(id: number, sucursalId: number): boolean {
  const r = rangoIds(sucursalId);
  return id >= r.desde && id < r.hasta;
}

/** Prefijo de folio: "S3-" en la tienda de la sucursal 3, vacío en el principal. */
export function prefijoFolio(): string {
  const s = sucursalDeTienda();
  return s ? `S${s}-` : '';
}

/**
 * Último consecutivo que el principal ya tiene de esta tienda, por base de folio
 * ("S3-VT-202612-" → 41). Si la base de la tienda se reinstala, sus folios siguen
 * después de esos en vez de repetirse. Lo llena la sincronización.
 */
const pisoDeFolios = new Map<string, number>();

export function fijarPisoFolios(pisos: Record<string, number>): void {
  for (const [base, n] of Object.entries(pisos)) {
    if (Number.isInteger(n) && n > (pisoDeFolios.get(base) ?? 0)) pisoDeFolios.set(base, n);
  }
}

export function pisoFolio(base: string): number {
  return pisoDeFolios.get(base) ?? 0;
}

/** Revisa la configuración al arrancar; en modo TIENDA falta algo → no arranca. */
export function validarModo(): void {
  if (!esTienda()) return;
  const faltan = ['ERP_SUCURSAL_ID', 'ERP_NUBE_URL', 'ERP_SYNC_TOKEN'].filter((k) => !(process.env[k] || '').trim());
  if (faltan.length) throw new Error(`ERP_MODO=TIENDA necesita: ${faltan.join(', ')}`);
  const s = sucursalDeTienda();
  if (!s) throw new Error('ERP_SUCURSAL_ID debe ser un número de sucursal');
  rangoIds(s);
}
