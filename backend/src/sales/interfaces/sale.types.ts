export interface DetalleCreateInput {
  productoId: number;
  loteId: number | null;
  cantidad: number;
  precioUnitario: number;
  descuento: number;
  iva: number;
  subtotal: number;
  total: number;
  costoUnitario: number;
  utilidad: number;
  /** Paquete: lo que salió de cada componente (ADR-014). */
  componentes?: { create: { productoId: number; loteId: number | null; cantidad: number; costoUnitario: number }[] };
}

export interface SalesQuery {
  page?: number;
  limit?: number;
  search?: string;
  estatus?: string;
  sinCfdi?: string;
  fechaInicio?: string;
  fechaFin?: string;
  clienteId?: number;
}
