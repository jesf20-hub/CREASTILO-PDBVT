import axios from 'axios';

// En el navegador, el mismo servidor que sirvió la página; en la app de escritorio, el local.
export const ORIGEN_SERVIDOR = (window as any).electronAPI ? 'http://localhost:3000' : '';
const API_BASE = `${ORIGEN_SERVIDOR}/api/v1`;

const api = axios.create({
  baseURL: API_BASE,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('accessToken');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => {
    if (response.data?.success && response.data?.data !== undefined) {
      response.data = response.data.data;
    }
    return response;
  },
  async (error) => {
    // Un 401 del propio login es contraseña equivocada o 2FA pendiente, no una
    // sesión vencida: recargar borraría el mensaje y el paso del código.
    if (error.response?.status === 401 && error.config?.url !== '/auth/login') {
      const refreshToken = localStorage.getItem('refreshToken');
      if (refreshToken && error.config.url !== '/auth/refresh') {
        try {
          const refreshRes = await axios.post(`${API_BASE}/auth/refresh`, { refreshToken });
          const refreshData = refreshRes.data?.data || refreshRes.data;
          localStorage.setItem('accessToken', refreshData.accessToken);
          localStorage.setItem('refreshToken', refreshData.refreshToken);
          error.config.headers.Authorization = `Bearer ${refreshData.accessToken}`;
          return api(error.config);
        } catch {
          localStorage.clear();
          window.location.href = '/login';
        }
      } else {
        localStorage.clear();
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  },
);

export default api;

export const authApi = {
  login: (data: { username: string; password: string; totpToken?: string }) => api.post('/auth/login', data),
  refresh: (refreshToken: string) => api.post('/auth/refresh', { refreshToken }),
  profile: () => api.get('/auth/profile'),
  logout: () => api.post('/auth/logout'),
};

export const usersApi = {
  list: (params?: any) => api.get('/users', { params }),
  get: (id: number) => api.get(`/users/${id}`),
  create: (data: any) => api.post('/users', data),
  update: (id: number, data: any) => api.put(`/users/${id}`, data),
  delete: (id: number) => api.delete(`/users/${id}`),
};

export const productsApi = {
  list: (params?: any) => api.get('/products', { params }),
  get: (id: number) => api.get(`/products/${id}`),
  create: (data: any) => api.post('/products', data),
  update: (id: number, data: any) => api.put(`/products/${id}`, data),
  byBarcode: (code: string) => api.get(`/products/barcode/${code}`),
  barcodeLabel: (id: number, copies?: number) => api.get(`/products/${id}/barcode`, { params: { copies } }),
  updatePrices: (data: any) => api.post('/products/update-prices', data),
  paquete: (id: number) => api.get(`/products/${id}/paquete`),
  guardarPaquete: (id: number, data: any) => api.put(`/products/${id}/paquete`, data),
  categories: () => api.get('/products/categories'),
  createCategory: (data: any) => api.post('/products/categories', data),
  updateCategory: (id: number, data: any) => api.put(`/products/categories/${id}`, data),
  brands: () => api.get('/products/brands'),
  createBrand: (data: any) => api.post('/products/brands', data),
  updateBrand: (id: number, data: any) => api.put(`/products/brands/${id}`, data),
  units: () => api.get('/products/units'),
  createUnit: (data: any) => api.post('/products/units', data),
  updateUnit: (id: number, data: any) => api.put(`/products/units/${id}`, data),
  importCsv: (data: any) => api.post('/products/import-csv', data, { headers: { 'Content-Type': 'multipart/form-data' } }),
};

export const inventoryApi = {
  list: (params?: any) => api.get('/inventory', { params }),
  movements: (params?: any) => api.get('/inventory/movements', { params }),
  lotes: (params?: any) => api.get('/inventory/lotes', { params }),
  adjust: (data: any) => api.post('/inventory/adjust', data),
  transfer: (data: any) => api.post('/inventory/transfer', data),
};

export const salesApi = {
  list: (params?: any) => api.get('/sales', { params }),
  get: (id: number) => api.get(`/sales/${id}`),
  create: (data: any) => api.post('/sales', data),
  cancel: (id: number, data: any) => api.post(`/sales/${id}/cancel`, data),
};

export const remisionesApi = {
  list: (params?: any) => api.get('/sales/remisiones', { params }),
  get: (id: number) => api.get(`/sales/remisiones/${id}`),
  create: (data: any) => api.post('/sales/remisiones', data),
  entregar: (id: number) => api.post(`/sales/remisiones/${id}/entregar`),
  facturar: (id: number) => api.post(`/sales/remisiones/${id}/facturar`),
};

export const facturasApi = {
  list: (params?: any) => api.get('/sales/facturas', { params }),
  cancelar: (id: number, data: { motivo: string }) => api.post(`/sales/facturas/${id}/cancelar`, data),
};

export const purchasesApi = {
  orders: (params?: any) => api.get('/purchases/orders', { params }),
  getOrder: (id: number) => api.get(`/purchases/orders/${id}`),
  createOrder: (data: any) => api.post('/purchases/orders', data),
  approveOrder: (id: number) => api.post(`/purchases/orders/${id}/approve`),
  cancelOrder: (id: number, motivo: string) => api.post(`/purchases/orders/${id}/cancel`, { motivo }),
  receive: (data: any) => api.post('/purchases/receive', data),
  autoGenerate: (data: { sucursalId: number; almacenId: number }) => api.post('/purchases/auto-generate', data),
};

export const clientsApi = {
  list: (params?: any) => api.get('/clients', { params }),
  get: (id: number) => api.get(`/clients/${id}`),
  create: (data: any) => api.post('/clients', data),
  update: (id: number, data: any) => api.put(`/clients/${id}`, data),
  getSales: (id: number) => api.get(`/clients/${id}/sales`),
  getPayments: (id: number) => api.get(`/clients/${id}/payments`),
  estadoCuenta: (id: number) => api.get(`/clients/${id}/estado-cuenta`),
  importCsv: (data: any) => api.post('/clients/import-csv', data, { headers: { 'Content-Type': 'multipart/form-data' } }),
};

export const providersApi = {
  list: (params?: any) => api.get('/providers', { params }),
  get: (id: number) => api.get(`/providers/${id}`),
  create: (data: any) => api.post('/providers', data),
  update: (id: number, data: any) => api.put(`/providers/${id}`, data),
  importCsv: (data: any) => api.post('/providers/import-csv', data, { headers: { 'Content-Type': 'multipart/form-data' } }),
};

export const accountsReceivableApi = {
  list: (params?: any) => api.get('/accounts-receivable', { params }),
  aging: () => api.get('/accounts-receivable/aging'),
  registerPayment: (data: any) => api.post('/accounts-receivable/payments', data),
};

export const accountsPayableApi = {
  list: (params?: any) => api.get('/accounts-payable', { params }),
  registerPayment: (data: any) => api.post('/accounts-payable/payments', data),
};

export const warehousesApi = {
  list: () => api.get('/warehouses'),
  get: (id: number) => api.get(`/warehouses/${id}`),
  create: (data: any) => api.post('/warehouses', data),
  update: (id: number, data: any) => api.put(`/warehouses/${id}`, data),
};

export const metodosPagoApi = {
  list: () => api.get('/metodos-pago'),
  create: (data: any) => api.post('/metodos-pago', data),
  update: (id: number, data: any) => api.put(`/metodos-pago/${id}`, data),
};

export const sucursalesApi = {
  list: () => api.get('/sucursales'),
  get: (id: number) => api.get(`/sucursales/${id}`),
  create: (data: any) => api.post('/sucursales', data),
  update: (id: number, data: any) => api.put(`/sucursales/${id}`, data),
};

export const requisitionsApi = {
  list: (params?: any) => api.get('/purchases/requisitions', { params }),
  get: (id: number) => api.get(`/purchases/requisitions/${id}`),
  create: (data: any) => api.post('/purchases/requisitions', data),
  submit: (id: number) => api.post(`/purchases/requisitions/${id}/submit`),
  approve: (id: number) => api.post(`/purchases/requisitions/${id}/approve`),
  reject: (id: number, motivo: string) => api.post(`/purchases/requisitions/${id}/reject`, { motivo }),
};

export const auditApi = {
  list: (params?: any) => api.get('/audit', { params }),
};

export const reportsApi = {
  inventory: (params?: any) => api.get('/reports/inventory', { params }),
  sales: (params?: any) => api.get('/reports/sales', { params }),
  purchases: (params?: any) => api.get('/reports/purchases', { params }),
  topProducts: (params?: any) => api.get('/reports/top-products', { params }),
  clientProfitability: () => api.get('/reports/client-profitability'),
  rentabilidad: (params?: any) => api.get('/reports/rentabilidad', { params }),
  ajustesMermas: (params?: any) => api.get('/reports/ajustes-mermas', { params }),
  inventoryRotation: () => api.get('/reports/inventory-rotation'),
  salesByCategory: (params?: any) => api.get('/reports/sales-by-category', { params }),
  filtros: (reporte?: string) => api.get('/reports/filtros', { params: { reporte } }),
  guardarFiltro: (data: { reporte: string; nombre: string; filtros: any }) => api.put('/reports/filtros', data),
  borrarFiltro: (id: number) => api.delete(`/reports/filtros/${id}`),
};

export const dashboardApi = {
  get: () => api.get('/dashboard'),
  trends: (params?: any) => api.get('/dashboard/trends', { params }),
  predictiveSales: () => api.get('/dashboard/predictive/sales'),
  predictiveStock: () => api.get('/dashboard/predictive/stock'),
};

export const cfdiApi = {
  catalogos: (tipo: string) => api.get(`/cfdi/catalogos/${tipo}`),
  config: () => api.get('/cfdi/config'),
  updateConfig: (data: any) => api.put('/cfdi/config', data),
  upsertConfig: (data: any) => api.post('/cfdi/config/upsert', data),
  invoices: (params?: any) => api.get('/cfdi/invoices', { params }),
  stamp: (ventaId: number) => api.post(`/cfdi/stamp/${ventaId}`),
  cancel: (ventaId: number, motivo: string) => api.post(`/cfdi/cancel/${ventaId}`, { motivo }),
  testPac: () => api.get('/cfdi/test-pac'),
};

export const cortesApi = {
  list: (params?: any) => api.get('/cortes', { params }),
  current: (sucursalId: number) => api.get(`/cortes/current/${sucursalId}`),
  abrir: (data: any) => api.post('/cortes', data),
  cerrar: (id: number, data: any) => api.post(`/cortes/${id}/cerrar`, data),
};

export const pospdvApi = {
  createSale: (data: any) => api.post('/pospdv/sale', data),
  getTicket: (id: number, format?: string, ancho?: 58 | 80) => api.get(`/pospdv/sale/${id}/ticket`, { params: { ...(format ? { format } : {}), ...(ancho ? { ancho } : {}) } }),
  // Equipo de la caja (ADR-014)
  equipoConfig: () => api.get('/pospdv/equipo/config'),
  guardarEquipoConfig: (data: { etiquetaBasculaModo?: string; etiquetaBasculaPlu?: number; abrirCajonEfectivo?: boolean }) => api.put('/pospdv/equipo/config', data),
  leerCodigo: (codigo: string, params?: { clienteId?: number; modo?: string; plu?: number }) => api.get(`/pospdv/equipo/codigo/${encodeURIComponent(codigo)}`, { params }),
  abrirCajon: (data: { pinSupervisor?: string; motivo?: string; sucursalId?: number }) => api.post('/pospdv/equipo/cajon', data),
  searchProducts: (q: string) => api.get('/pospdv/products/search', { params: { q } }),
  searchClients: (q: string) => api.get('/pospdv/clients/search', { params: { q } }),
  fastProducts: () => api.get('/pospdv/products/fast'),
  holdSale: (data: any) => api.post('/pospdv/sale/hold', data),
  heldSales: () => api.get('/pospdv/sale/hold'),
  recallSale: (id: string) => api.post(`/pospdv/sale/hold/${id}/recall`),
  retiro: (data: any) => api.post('/pospdv/corte/retiro', data),
  entrada: (data: any) => api.post('/pospdv/corte/entrada', data),
  quickClient: (data: any) => api.post('/pospdv/clients/quick', data),
  notaVenta: (data: any) => api.post('/pospdv/nota-venta', data),
  devolucion: (data: any) => api.post('/pospdv/devolucion', data),
  reporteX: (sucursalId: number) => api.get(`/pospdv/corte/reporte-x/${sucursalId}`),
  estadoEfectivo: (sucursalId: number) => api.get(`/pospdv/corte/efectivo/${sucursalId}`),
  listCortes: (params?: any) => api.get('/pospdv/cortes', { params }),
  corteCurrent: (sucursalId: number) => api.get(`/pospdv/corte/current/${sucursalId}`),
  openCorte: (data: any) => api.post('/pospdv/corte/open', data),
  closeCorte: (id: number, data: any) => api.post(`/pospdv/corte/${id}/close`, data),
};

export const rolesApi = {
  list: () => api.get('/roles'),
  get: (id: number) => api.get(`/roles/${id}`),
  create: (data: any) => api.post('/roles', data),
  update: (id: number, data: any) => api.put(`/roles/${id}`, data),
  permisosAll: () => api.get('/roles/permisos/all'),
  assignPermisos: (id: number, permisoIds: number[]) => api.put(`/roles/${id}/permisos`, { permisoIds }),
};

export const configuracionApi = {
  get: () => api.get('/configuracion'),
  update: (data: any) => api.put('/configuracion', data),
};

export const cotizacionesApi = {
  list: (params?: any) => api.get('/cotizaciones', { params }),
  get: (id: number) => api.get(`/cotizaciones/${id}`),
  create: (data: any) => api.post('/cotizaciones', data),
  update: (id: number, data: any) => api.put(`/cotizaciones/${id}`, data),
  convertir: (id: number, sucursalId: number) => api.post(`/cotizaciones/${id}/convertir`, { sucursalId }),
};

export const devolucionesApi = {
  list: (params?: any) => api.get('/devoluciones', { params }),
  get: (id: number) => api.get(`/devoluciones/${id}`),
  create: (data: any) => api.post('/devoluciones', data),
};

export const pedidosApi = {
  list: (params?: any) => api.get('/pedidos', { params }),
  get: (id: number) => api.get(`/pedidos/${id}`),
  create: (data: any) => api.post('/pedidos', data),
  convertir: (id: number) => api.post(`/pedidos/${id}/convertir`),
  ruta: (vendedorId: number) => api.get(`/pedidos/ruta/${vendedorId}`),
};

export const backupApi = {
  create: () => api.post('/backup'),
  list: () => api.get('/backup'),
  restore: (filename: string) => api.post(`/backup/restore/${encodeURIComponent(filename)}`),
  remove: (filename: string) => api.delete(`/backup/${encodeURIComponent(filename)}`),
};

export const commissionsApi = {
  config: () => api.get('/commissions/config'),
  saveConfig: (data: any) => api.post('/commissions/config', data),
  updateConfig: (id: number, data: any) => api.put(`/commissions/config/${id}`, data),
  removeConfig: (id: number) => api.delete(`/commissions/config/${id}`),
  calculate: (data: any) => api.post('/commissions/calculate', data),
  pending: () => api.get('/commissions/pending'),
  pay: (id: number) => api.post(`/commissions/pay/${id}`),
  payBatch: (vendedorId: number) => api.post(`/commissions/pay-batch/${vendedorId}`),
};

export const promotionsApi = {
  list: (params?: any) => api.get('/promotions', { params }),
  get: (id: number) => api.get(`/promotions/${id}`),
  create: (data: any) => api.post('/promotions', data),
  update: (id: number, data: any) => api.put(`/promotions/${id}`, data),
  remove: (id: number) => api.delete(`/promotions/${id}`),
  productPromotions: (productoId: number, clienteId?: number) =>
    api.get(`/promotions/product/${productoId}`, { params: { clienteId } }),
};

export const cartaPorteApi = {
  list: (params?: any) => api.get('/carta-porte', { params }),
  getByCfdi: (cfdiId: number) => api.get(`/carta-porte/cfdi/${cfdiId}`),
  create: (data: any) => api.post('/carta-porte', data),
};

// Fase 3 (finanzas): ADR-013
export const contableApi = {
  periodos: () => api.get('/contable/periodos'),
  cuentas: (params?: any) => api.get('/contable/cuentas', { params }),
  roles: () => api.get('/contable/roles'),
  asignarRol: (rol: string, cuentaId: number) => api.put(`/contable/roles/${rol}`, { cuentaId }),
  generar: (desde: string, hasta: string) => api.post('/contable/generar', { desde, hasta }),
  balanzaRango: (desde: string, hasta: string) => api.get('/contable/balanza-rango', { params: { desde, hasta } }),
  satCatalogo: (anio: number, mes: number) => api.get('/contable/sat/catalogo', { params: { anio, mes } }),
  satBalanza: (anio: number, mes: number, tipoEnvio: 'N' | 'C', fechaModBal?: string) =>
    api.get('/contable/sat/balanza', { params: { anio, mes, tipoEnvio, fechaModBal: fechaModBal || undefined } }),
  satPolizas: (anio: number, mes: number, solicitud: string, numero: string) =>
    api.get('/contable/sat/polizas', { params: { anio, mes, solicitud, numero } }),
  polizasCsv: (desde: string, hasta: string) => api.get('/contable/polizas-csv', { params: { desde, hasta } }),
  cierreEjercicio: (anio: number) => api.post('/contable/cierre-ejercicio', { anio }),
};

export const bancosApi = {
  cuentas: () => api.get('/bancos/cuentas'),
  crearCuenta: (data: any) => api.post('/bancos/cuentas', data),
  actualizarCuenta: (id: number, data: any) => api.put(`/bancos/cuentas/${id}`, data),
  movimientos: (id: number, params?: any) => api.get(`/bancos/cuentas/${id}/movimientos`, { params }),
  movimientoManual: (data: any) => api.post('/bancos/movimientos', data),
  cancelarMovimiento: (id: number) => api.post(`/bancos/movimientos/${id}/cancelar`, {}),
  pendientes: (params?: any) => api.get('/bancos/pendientes', { params }),
  registrarPendientes: (data: any) => api.post('/bancos/pendientes/registrar', data),
  importarEstado: (id: number, csv: string) => api.post(`/bancos/cuentas/${id}/estado-cuenta`, { csv }),
  conciliacion: (id: number) => api.get(`/bancos/cuentas/${id}/conciliacion`),
  conciliarAuto: (id: number, dias: number) => api.post(`/bancos/cuentas/${id}/conciliar-auto`, { dias }),
  conciliar: (lineaId: number, movimientoId: number) => api.post(`/bancos/lineas/${lineaId}/conciliar`, { movimientoId }),
  desconciliar: (lineaId: number) => api.post(`/bancos/lineas/${lineaId}/desconciliar`, {}),
  movimientoDesdeLinea: (lineaId: number, data: any) => api.post(`/bancos/lineas/${lineaId}/movimiento`, data),
  borrarLinea: (lineaId: number) => api.delete(`/bancos/lineas/${lineaId}`),
};

export const nominaApi = {
  parametros: () => api.get('/nomina/parametros'),
  guardarParametros: (valores: Record<string, number>) => api.put('/nomina/parametros', { valores }),
  guardarTarifa: (renglones: any[]) => api.put('/nomina/tarifa-isr', { renglones }),
  empleados: (params?: any) => api.get('/nomina/empleados', { params }),
  crearEmpleado: (data: any) => api.post('/nomina/empleados', data),
  actualizarEmpleado: (id: number, data: any) => api.put(`/nomina/empleados/${id}`, data),
  asistencia: (fecha: string) => api.get('/nomina/asistencia', { params: { fecha } }),
  marcarAsistencia: (fecha: string, registros: any[]) => api.put('/nomina/asistencia', { fecha, registros }),
  list: (params?: any) => api.get('/nomina', { params }),
  get: (id: number) => api.get(`/nomina/${id}`),
  construir: (data: any) => api.post('/nomina', data),
  ajustarLinea: (id: number, lineaId: number, data: any) => api.put(`/nomina/${id}/lineas/${lineaId}`, data),
  pagar: (id: number, data: any) => api.post(`/nomina/${id}/pagar`, data),
  cancelar: (id: number) => api.post(`/nomina/${id}/cancelar`, {}),
};

export const financialApi = {
  incomeStatement: (periodoId: number) => api.get(`/reports/financial/income-statement/${periodoId}`),
  balanceSheet: (periodoId: number) => api.get(`/reports/financial/balance-sheet/${periodoId}`),
  cashFlow: (periodoId: number) => api.get(`/reports/financial/cash-flow/${periodoId}`),
};

export const tenantsApi = {
  list: () => api.get('/tenants'),
  get: (id: number) => api.get(`/tenants/${id}`),
  create: (data: any) => api.post('/tenants', data),
  update: (id: number, data: any) => api.put(`/tenants/${id}`, data),
  delete: (id: number) => api.delete(`/tenants/${id}`),
  addSucursal: (id: number, sucursalId: number) => api.post(`/tenants/${id}/sucursales`, { sucursalId }),
  removeSucursal: (id: number, sucursalId: number) => api.delete(`/tenants/${id}/sucursales/${sucursalId}`),
};

export { api };

// Fase 1 (ADR-011): catálogo de motivos y autorizaciones con PIN de supervisor.
export const motivosApi = {
  list: (tipo?: string, todos = false) => api.get('/motivos', { params: { tipo, todos: todos || undefined } }),
  create: (data: { tipo: string; descripcion: string; evitable?: boolean }) => api.post('/motivos', data),
  update: (id: number, data: { descripcion?: string; activo?: boolean; evitable?: boolean }) => api.put(`/motivos/${id}`, data),
  remove: (id: number) => api.delete(`/motivos/${id}`),
};

export const autorizacionesApi = {
  list: (params?: { accion?: string; desde?: string; hasta?: string; page?: number }) => api.get('/autorizaciones', { params }),
  miPin: () => api.get('/autorizaciones/mi-pin'),
  cambiarMiPin: (data: { password: string; pin?: string }) => api.put('/autorizaciones/mi-pin', data),
  asignarPin: (usuarioId: number, pin?: string) => api.put(`/autorizaciones/pin/${usuarioId}`, { pin }),
};

// Fase 2 — reparto (ADR-012)
export const rutasApi = {
  list: (params?: { estatus?: string; fecha?: string; page?: number }) => api.get('/rutas', { params }),
  get: (id: number) => api.get(`/rutas/${id}`),
  vehiculos: () => api.get('/rutas/vehiculos'),
  pedidosDisponibles: (origenAlmacenId: number, exceptoRutaId?: number) =>
    api.get('/rutas/pedidos-disponibles', { params: { origenAlmacenId, exceptoRutaId } }),
  plan: (data: any) => api.post('/rutas', data),
  replan: (id: number, data: any) => api.put(`/rutas/${id}`, data),
  cargar: (id: number) => api.post(`/rutas/${id}/cargar`),
  entregar: (id: number, paradaId: number, data: any) => api.post(`/rutas/${id}/paradas/${paradaId}/entregar`, data),
  noEntregado: (id: number, paradaId: number, data: { motivoId?: number; motivo?: string }) =>
    api.post(`/rutas/${id}/paradas/${paradaId}/no-entregado`, data),
  cerrar: (id: number, data?: { faltantes?: { productoId: number; cantidad: number }[]; motivoFaltanteId?: number; notas?: string }) => api.post(`/rutas/${id}/cerrar`, data ?? {}),
  cancelar: (id: number, motivo: string) => api.post(`/rutas/${id}/cancelar`, { motivo }),
};

export const traspasosApi = {
  list: (params?: { estatus?: string; almacenId?: number; page?: number }) => api.get('/traspasos', { params }),
  get: (id: number) => api.get(`/traspasos/${id}`),
  enviar: (data: any) => api.post('/traspasos', data),
  recibir: (id: number, data: any) => api.post(`/traspasos/${id}/recibir`, data),
  cancelar: (id: number, motivo: string) => api.post(`/traspasos/${id}/cancelar`, { motivo }),
};

export const visitasApi = {
  list: (params?: any) => api.get('/visitas', { params }),
  agenda: (vendedorId?: number, fecha?: string) => api.get('/visitas/agenda', { params: { vendedorId, fecha } }),
  resumen: (params: { vendedorId?: number; desde?: string; hasta?: string }) => api.get('/visitas/resumen', { params }),
  cartera: (vendedorId?: number, sinAsignar = false) => api.get('/visitas/cartera', { params: { vendedorId, sinAsignar: sinAsignar || undefined } }),
  asignar: (clienteId: number, data: { vendedorId?: number | null; dias?: number[]; ordenVisita?: number | null }) =>
    api.put(`/visitas/cartera/${clienteId}`, data),
  sinVenta: (data: { clienteId: number; vendedorId?: number; fecha?: string; motivoId: number; notas?: string }) =>
    api.post('/visitas/sin-venta', data),
};

export const transformacionesApi = {
  list: (params?: any) => api.get('/transformaciones', { params }),
  get: (id: number) => api.get(`/transformaciones/${id}`),
  create: (data: any) => api.post('/transformaciones', data),
  cancelar: (id: number, motivo: string) => api.post(`/transformaciones/${id}/cancelar`, { motivo }),
};

export const mermasApi = {
  list: (params?: any) => api.get('/mermas', { params }),
  reporte: (params?: { desde?: string; hasta?: string; almacenId?: number }) => api.get('/mermas/reporte', { params }),
  create: (data: { productoId: number; almacenId: number; cantidad: number; motivoId: number; notas?: string }) => api.post('/mermas', data),
  cancelar: (id: number, motivo: string) => api.post(`/mermas/${id}/cancelar`, { motivo }),
  bajaLote: (loteId: number, data: { motivoId?: number; notas?: string }) => api.post(`/mermas/lote/${loteId}`, data),
  estimar: (params: { productoId: number; almacenId: number; cantidad: number }) => api.get('/mermas/estimar', { params }),
};

// Fase 4: ADR-014
export const preciosApi = {
  resolver: (data: { clienteId?: number | null; basePorOmision?: string; items: { productoId: number; cantidad?: number }[] }) =>
    api.post('/precios/resolver', data),
  historial: (params?: any) => api.get('/precios/historial', { params }),
  listas: () => api.get('/precios/listas'),
  lista: (id: number) => api.get(`/precios/listas/${id}`),
  crearLista: (data: any) => api.post('/precios/listas', data),
  actualizarLista: (id: number, data: any) => api.put(`/precios/listas/${id}`, data),
  borrarLista: (id: number) => api.delete(`/precios/listas/${id}`),
  guardarRenglones: (id: number, renglones: any[], motivo?: string) => api.put(`/precios/listas/${id}/renglones`, { renglones, motivo }),
  borrarRenglon: (id: number, renglonId: number) => api.delete(`/precios/listas/${id}/renglones/${renglonId}`),
  asignarClientes: (id: number, clienteIds: number[]) => api.put(`/precios/listas/${id}/clientes`, { clienteIds }),
};

// Sucursales con servidor propio que se sincroniza con el principal (Fase 4, ADR-014).
export const syncApi = {
  estado: () => api.get('/sync/estado'),
  ahora: () => api.post('/sync/ahora'),
  tiendas: () => api.get('/sync/tiendas'),
  generarToken: (sucursalId: number) => api.post(`/sync/tiendas/${sucursalId}/token`),
  desactivar: (sucursalId: number) => api.post(`/sync/tiendas/${sucursalId}/desactivar`),
};

// Agentes por departamento (ADR-017).
export const agentesApi = {
  mapa: () => api.get('/agentes/mapa'),
  porAutorizar: () => api.get('/agentes/por-autorizar'),
  departamento: (clave: string) => api.get(`/agentes/departamentos/${clave}`),
  revisar: (almacenId: number) => api.post('/agentes/revisar', { almacenId }),
  pausarTodos: () => api.post('/agentes/pausar-todos'),
  estado: (clave: string, activo: boolean) => api.post(`/agentes/departamentos/${clave}/estado`, { activo }),
  parametros: (clave: string, parametros: Record<string, number>) => api.put(`/agentes/departamentos/${clave}/parametros`, { parametros }),
  reintentar: (tareaId: number) => api.post(`/agentes/tareas/${tareaId}/reintentar`),
};

export const resurtidoApi = {
  list: (params: any) => api.get('/products/resurtido', { params }),
  almacenes: () => api.get('/products/resurtido/almacenes'),
  detalle: (productoId: number) => api.get(`/products/${productoId}/resurtido`),
  guardarProveedor: (productoId: number, proveedorId: number, data: { costo?: number; preferido?: boolean }) =>
    api.put(`/products/${productoId}/proveedores/${proveedorId}`, data),
  quitarProveedor: (productoId: number, proveedorId: number) => api.delete(`/products/${productoId}/proveedores/${proveedorId}`),
  guardarMinimos: (productoId: number, almacenId: number, data: { puntoReorden: number; existenciaMaxima: number }) =>
    api.put(`/products/${productoId}/resurtido/${almacenId}`, data),
};
