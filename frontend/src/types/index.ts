export interface User {
  id: number;
  username: string;
  email: string;
  nombre: string;
  apellidos: string;
  telefono?: string;
  sucursalId?: number;
  almacenId?: number;
  estatus: string;
  roles: Role[];
}

export interface Role {
  id: number;
  nombre: string;
  nivel: number;
  permisos?: RolePermiso[];
}

export interface RolePermiso {
  permiso: Permiso;
}

export interface Permiso {
  id: number;
  nombre: string;
  recurso: string;
  accion: string;
}

export interface Sucursal {
  id: number;
  codigo: string;
  nombre: string;
  ciudad: string;
  estado: string;
}

export interface Almacen {
  id: number;
  codigo: string;
  nombre: string;
  tipo: string;
  sucursalId: number;
  sucursal?: Sucursal;
}

export interface Producto {
  id: number;
  codigoInterno: string;
  codigoBarras?: string;
  descripcionCorta: string;
  descripcionLarga?: string;
  marca?: Marca;
  categoria: Categoria;
  unidadMedida: UnidadMedida;
  iva: number;
  ieps: number;
  precioCompra: number;
  precioMenudeo: number;
  precioMayoreo: number;
  precioDistribuidor: number;
  aplicaLote: boolean;
  aplicaCaducidad: boolean;
  estatus: string;
  inventario?: InventarioItem[];
  lotes?: ProductoLote[];
}

export interface Categoria {
  id: number;
  codigo: string;
  nombre: string;
  categoriaPadreId?: number;
  subcategorias?: Categoria[];
}

export interface Marca {
  id: number;
  nombre: string;
}

export interface UnidadMedida {
  id: number;
  codigo: string;
  nombre: string;
  abreviacion: string;
}

export interface InventarioItem {
  id: number;
  productoId: number;
  almacenId: number;
  almacen: Almacen;
  existenciaActual: number;
  existenciaComprometida: number;
  existenciaDisponible: number;
  existenciaMinima: number;
  existenciaMaxima: number;
  puntoReorden: number;
  ultimoCosto: number;
  costoPromedio: number;
  producto?: Producto;
}

export interface ProductoLote {
  id: number;
  productoId: number;
  numeroLote: string;
  fechaIngreso: string;
  fechaCaducidad?: string;
  cantidadInicial: number;
  cantidadActual: number;
  costoUnitario: number;
  estatus: string;
}

export interface MovimientoInventario {
  id: number;
  productoId: number;
  almacenId: number;
  loteId?: number;
  tipoMovimiento: string;
  cantidad: number;
  costoUnitario: number;
  costoTotal: number;
  existenciaAntes: number;
  existenciaDespues: number;
  usuario: { id: number; nombre: string; apellidos: string };
  fechaMovimiento: string;
  observaciones?: string;
}

export interface Cliente {
  id: number;
  codigo: string;
  rfc?: string;
  razonSocial?: string;
  nombreComercial?: string;
  contactoNombre?: string;
  contactoEmail?: string;
  contactoTelefono?: string;
  direccion?: string;
  colonia?: string;
  ciudad?: string;
  estado?: string;
  diasCredito: number;
  limiteCredito: number;
  saldoActual: number;
  estatus: string;
}

export interface Proveedor {
  id: number;
  codigo: string;
  rfc: string;
  razonSocial: string;
  nombreComercial?: string;
  contactoNombre?: string;
  contactoEmail?: string;
  contactoTelefono?: string;
  diasCredito: number;
  limiteCredito: number;
  saldoActual: number;
  estatus: string;
}

export interface Venta {
  id: number;
  folio: string;
  cliente?: Cliente;
  vendedor: { id: number; nombre: string; apellidos: string };
  tipoVenta: string;
  subtotal: number;
  descuento: number;
  iva: number;
  total: number;
  metodoPago: string;
  estatus: string;
  detalles: VentaDetalle[];
  pagos: VentaPago[];
  createdAt: string;
}

export interface VentaDetalle {
  id: number;
  productoId: number;
  producto: { id: number; descripcionCorta: string; codigoInterno: string };
  cantidad: number;
  precioUnitario: number;
  descuento: number;
  subtotal: number;
  total: number;
}

export interface VentaPago {
  id: number;
  metodoPago: string;
  monto: number;
  cambio: number;
}

export interface OrdenCompra {
  id: number;
  folio: string;
  proveedor: Proveedor;
  almacenDestino: Almacen;
  estatus: string;
  subtotal: number;
  iva: number;
  total: number;
  detalles: OrdenCompraDetalle[];
  createdAt: string;
}

export interface OrdenCompraDetalle {
  id: number;
  productoId: number;
  producto: Producto;
  cantidadOrdenada: number;
  cantidadRecibida: number;
  costoUnitario: number;
  subtotal: number;
  total: number;
}

export interface CuentaCobrar {
  id: number;
  ventaId: number;
  cliente: Cliente;
  fechaVenta: string;
  fechaVencimiento: string;
  montoOriginal: number;
  saldoPendiente: number;
  diasCredito: number;
  estatus: string;
  abonos: CuentaCobrarAbono[];
}

export interface CuentaCobrarAbono {
  id: number;
  fechaAbono: string;
  monto: number;
  metodoPago: string;
}

export interface AuditoriaEntry {
  id: number;
  usuario?: { id: number; username: string; nombre: string; apellidos: string };
  username?: string;
  ipAddress?: string;
  accion: string;
  recursoTipo: string;
  recursoId?: number;
  datosAnteriores?: any;
  datosNuevos?: any;
  nivel: string;
  createdAt: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface DashboardData {
  ventasDia: { total: number; subtotal: number; descuento: number; iva: number; count: number };
  ventasMes: { total: number; subtotal: number; descuento: number; iva: number; count: number };
  ventasDiaCount: number;
  inventarioValorizado: { valorCosto: number; valorVenta: number; totalProductos: number; totalUnidades: number };
  productosAgotados: number;
  productosReorden: number;
  cxcTotal: { total: number; count: number };
  cxpTotal: { total: number; count: number };
  topProductos: { id: number; descripcionCorta: string; cantidadVendida: number; totalVentas: number }[];
  lotesPorCaducar: number;
}
