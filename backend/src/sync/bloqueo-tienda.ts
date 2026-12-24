import type { NextFunction, Request, Response } from 'express';
import { esTienda } from './modo';

/**
 * En el servidor de una tienda (ERP_MODO=TIENDA) los catálogos se editan en el
 * principal: la tienda los recibe en cada sincronización y cualquier cambio local se
 * perdería con la siguiente bajada. Aquí se bloquean esas escrituras.
 *
 * Sí se permite dar de alta clientes en la tienda (venta a un cliente nuevo sin
 * internet): suben al principal. Editarlos no, porque el principal es el dueño.
 *
 * También se captura el Resurtido: los mínimos son de la tienda y suben con su inventario;
 * los proveedores de cada producto se quedan aquí, porque no se sincronizan (ADR-018).
 */
const PREFIJO = '/api/v1/';

const CATALOGOS = [
  'products', 'precios', 'users', 'roles', 'motivos', 'sucursales', 'warehouses',
  'providers', 'metodos-pago', 'cajas', 'tenants',
];

/** Escrituras permitidas dentro de un catálogo bloqueado (no cambian el catálogo). */
const PERMITIDAS = new Set(['POST precios/resolver']);
const RESURTIDO = /^(PUT products\/\d+\/resurtido\/\d+|(PUT|DELETE) products\/\d+\/proveedores\/\d+)$/;

/** Cambian datos del usuario que vienen del principal (contraseña, PIN). */
const CUENTA = ['auth/change-password', 'auth/forgot-password', 'auth/reset-password', 'autorizaciones/mi-pin', 'autorizaciones/pin'];

export const MENSAJE_BLOQUEO = 'En la tienda no se edita: se cambia en el servidor principal y llega con la sincronización.';

/** Devuelve el motivo del bloqueo, o null si la petición puede pasar. */
export function motivoBloqueo(metodo: string, ruta: string): string | null {
  const m = metodo.toUpperCase();
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return null;
  // Express no distingue mayúsculas en las rutas: /API/V1/Products llega al mismo controlador.
  const camino = ruta.split('?')[0].toLowerCase();
  if (!camino.startsWith(PREFIJO)) return null;
  const r = camino.slice(PREFIJO.length).replace(/\/+$/, '');
  const recurso = r.split('/')[0];

  if (PERMITIDAS.has(`${m} ${r}`) || RESURTIDO.test(`${m} ${r}`)) return null;
  if (CATALOGOS.includes(recurso)) return MENSAJE_BLOQUEO;
  if (CUENTA.some((c) => r === c || r.startsWith(`${c}/`))) return MENSAJE_BLOQUEO;
  // Clientes: alta sí (POST /clients); edición, importación y baja no.
  if (recurso === 'clients' && !(m === 'POST' && r === 'clients')) return MENSAJE_BLOQUEO;
  return null;
}

/** Middleware de Express; sólo se registra en modo TIENDA. */
export function bloqueoTienda(req: Request, res: Response, next: NextFunction) {
  if (!esTienda()) return next();
  const motivo = motivoBloqueo(req.method, req.originalUrl || req.url);
  if (!motivo) return next();
  res.status(403).json({ success: false, statusCode: 403, message: motivo, codigo: 'EDITAR_EN_PRINCIPAL' });
}
