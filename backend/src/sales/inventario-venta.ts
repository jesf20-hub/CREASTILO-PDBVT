import { Prisma, TipoReferenciaMovimiento } from '@prisma/client';

type Tx = Prisma.TransactionClient;

export interface DetalleARegresar {
  id: number;
  productoId: number;
  loteId: number | null;
  cantidad: Prisma.Decimal | number;
  costoUnitario: Prisma.Decimal | number | null;
}

/** Lo que regresó al inventario: producto (o componente del paquete), lote, cantidad y costo. */
export interface Regreso {
  productoId: number;
  loteId: number | null;
  cantidad: number;
  costo: number;
}

/** Almacén del que salió la venta: el guardado o, en ventas viejas, el de la sucursal. */
export function almacenDeVenta(venta: { almacenId?: number | null; sucursalId: number }): number {
  return venta.almacenId ?? venta.sucursalId;
}

/**
 * Regresa al inventario `cantidad` de un renglón de venta (cancelación o devolución).
 * Si el renglón es un paquete, regresa la parte proporcional de cada componente a los
 * mismos lotes de los que salió; si no, el producto a su lote. Deja un movimiento
 * DEVOLUCION_VENTA por cada cosa que regresa (Fase 4, ADR-014).
 */
export async function regresarDetalle(
  tx: Tx,
  args: {
    detalle: DetalleARegresar;
    cantidad: number;
    almacenId: number;
    userId: number;
    referenciaTipo: TipoReferenciaMovimiento;
    referenciaId: number;
    observaciones: string;
  },
): Promise<Regreso[]> {
  const { detalle, cantidad, almacenId } = args;
  const hechos: Regreso[] = [];
  if (cantidad <= 0) return hechos;
  const vendida = Number(detalle.cantidad);

  const componentes = await tx.ventaDetalleComponente.findMany({ where: { ventaDetalleId: detalle.id } });
  const regresos = componentes.length
    ? componentes.map((c) => ({
        productoId: c.productoId,
        loteId: c.loteId,
        cantidad: vendida > 0 ? Number(c.cantidad) * (cantidad / vendida) : 0,
        costo: Number(c.costoUnitario),
      }))
    : [{ productoId: detalle.productoId, loteId: detalle.loteId, cantidad, costo: Number(detalle.costoUnitario ?? 0) }];

  for (const r of regresos) {
    const cant = Math.round(r.cantidad * 10000) / 10000;
    if (cant <= 0) continue;

    // La fila puede no existir (por ejemplo, la camioneta ya se cerró y se borró): se crea en cero.
    await tx.inventario.upsert({
      where: { productoId_almacenId: { productoId: r.productoId, almacenId } },
      create: { productoId: r.productoId, almacenId, existenciaActual: 0, ultimoCosto: r.costo },
      update: {},
    });
    const [inv] = await tx.$queryRawUnsafe<any[]>(
      `SELECT "existencia_actual" FROM "inventario" WHERE "producto_id" = $1 AND "almacen_id" = $2 FOR UPDATE`,
      r.productoId, almacenId,
    );
    const antes = Number(inv?.existencia_actual ?? 0);
    await tx.$executeRawUnsafe(
      `UPDATE "inventario" SET "existencia_actual" = "existencia_actual" + $1 WHERE "producto_id" = $2 AND "almacen_id" = $3`,
      cant, r.productoId, almacenId,
    );
    if (r.loteId) {
      await tx.$executeRawUnsafe(
        `UPDATE "producto_lotes" SET "cantidad_actual" = "cantidad_actual" + $1 WHERE "id" = $2`,
        cant, r.loteId,
      );
    }
    await tx.movimientoInventario.create({
      data: {
        productoId: r.productoId,
        almacenId,
        loteId: r.loteId,
        tipoMovimiento: 'DEVOLUCION_VENTA',
        referenciaTipo: args.referenciaTipo,
        referenciaId: args.referenciaId,
        cantidad: cant,
        costoUnitario: r.costo,
        costoTotal: r.costo * cant,
        existenciaAntes: antes,
        existenciaDespues: antes + cant,
        usuarioId: args.userId,
        observaciones: args.observaciones,
      },
    });
    hechos.push({ productoId: r.productoId, loteId: r.loteId, cantidad: cant, costo: r.costo });
  }
  return hechos;
}
