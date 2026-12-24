/** Un proveedor de un producto, con lo que hace falta para compararlo. */
export interface OpcionProveedor {
  proveedorId: number;
  esPrincipal: boolean;
  /** Último costo de este proveedor; 0 si no lo tiene capturado. */
  costoPropio: number;
}

/**
 * El primero es a quien se le pide: los preferidos antes que el resto y, de cada grupo, el más
 * barato. Los que no tienen costo propio van al final de su grupo; en empate, el id menor.
 * Las ligas y los proveedores inactivos se quitan antes de llamarla.
 */
export function ordenarProveedores<T extends OpcionProveedor>(opciones: T[]): T[] {
  return [...opciones].sort(
    (a, b) =>
      Number(b.esPrincipal) - Number(a.esPrincipal) ||
      Number(b.costoPropio > 0) - Number(a.costoPropio > 0) ||
      a.costoPropio - b.costoPropio ||
      a.proveedorId - b.proveedorId,
  );
}

/** Condición de Prisma de una liga que cuenta: activa y con el proveedor ACTIVO. */
export const LIGA_VIGENTE = { activo: true, proveedor: { estatus: 'ACTIVO' as const } };

/** `ordenarProveedores` sobre ligas de la base; las devuelve tal como llegaron. */
export function ordenarLigas<T extends { proveedorId: number; esPrincipal: boolean; ultimoCosto: unknown }>(ligas: T[]): T[] {
  return ordenarProveedores(
    ligas.map((liga) => ({
      proveedorId: liga.proveedorId,
      esPrincipal: liga.esPrincipal,
      costoPropio: Number(liga.ultimoCosto ?? 0),
      liga,
    })),
  ).map((opcion) => opcion.liga);
}
