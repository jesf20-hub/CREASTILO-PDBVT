/**
 * Catálogo de permisos: un permiso por recurso y acción, más los extra. El seed los crea y
 * se le dan todos a ADMIN; una prueba revisa que los controladores y el menú sólo pidan
 * permisos de esta lista.
 */
export const RECURSOS = ['dashboard', 'sales', 'products', 'purchases', 'inventory', 'clients', 'providers',
  'accounts_receivable', 'accounts_payable', 'users', 'roles', 'reports', 'audit', 'cfdi',
  'warehouses', 'cortes', 'commissions', 'promotions', 'catalog', 'configuracion', 'cotizaciones',
  'devoluciones', 'backup', 'workflow', 'notifications', 'tenant', 'motivos',
  // Fase 2 (reparto): ADR-012
  'rutas', 'visitas', 'mermas',
  // Fase 3 (finanzas): ADR-013
  'contable', 'bancos', 'nomina',
  // Fase 4: ADR-014
  'precios', 'transformaciones'];

export const ACCIONES = ['read', 'create', 'update', 'delete'];

export const PERMISOS_EXTRA = [
  { nombre: 'sales.cancel', recurso: 'sales', accion: 'cancel' },
  { nombre: 'purchases.approve', recurso: 'purchases', accion: 'approve' },
  { nombre: 'purchases.receive', recurso: 'purchases', accion: 'receive' },
  { nombre: 'inventory.adjust', recurso: 'inventory', accion: 'adjust' },
  { nombre: 'inventory.transfer', recurso: 'inventory', accion: 'transfer' },
  // Entregar en la parada (o marcarla no entregada): el chofer, sin poder planear rutas.
  { nombre: 'rutas.deliver', recurso: 'rutas', accion: 'deliver' },
  { nombre: 'cortes.close', recurso: 'cortes', accion: 'close' },
  { nombre: 'cfdi.stamp', recurso: 'cfdi', accion: 'stamp' },
  { nombre: 'cfdi.cancel', recurso: 'cfdi', accion: 'cancel' },
  { nombre: 'reports.export', recurso: 'reports', accion: 'export' },
  { nombre: 'backup.restore', recurso: 'backup', accion: 'restore' },
  // PIN de supervisor: quien tiene approve autoriza cancelaciones, retiros, precios
  // abajo del margen y crédito excedido. Ver docs/vault/Decisiones/ADR-011-fase-1-caja-y-ventas.md
  { nombre: 'autorizaciones.read', recurso: 'autorizaciones', accion: 'read' },
  { nombre: 'autorizaciones.approve', recurso: 'autorizaciones', accion: 'approve' },
  // Estos tres ya se usaban en @Permissions() de sus controladores pero nunca se
  // habían sembrado — el endpoint era inalcanzable para todos, incluido ADMIN.
  // Ver docs/vault/Decisiones/ADR-004-endpoints-sin-guardia-y-huecos-medios.md
  { nombre: 'purchases.cancel', recurso: 'purchases', accion: 'cancel' },
  { nombre: 'accounts_payable.payment', recurso: 'accounts_payable', accion: 'payment' },
  { nombre: 'accounts_receivable.payment', recurso: 'accounts_receivable', accion: 'payment' },
  // Mapa de los agentes por departamento (ADR-017).
  { nombre: 'agentes.read', recurso: 'agentes', accion: 'read' },
  { nombre: 'agentes.update', recurso: 'agentes', accion: 'update' },
];

/** Todos los nombres de permiso, en el orden en que los crea el seed. */
export function nombresDePermisos(): string[] {
  return [...RECURSOS.flatMap((r) => ACCIONES.map((a) => `${r}.${a}`)), ...PERMISOS_EXTRA.map((p) => p.nombre)];
}
