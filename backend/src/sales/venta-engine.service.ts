import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SupervisorService } from '../common/services/supervisor.service';
import { CreateSaleDto } from './dto/sale.dto';
import { DetalleCreateInput } from './interfaces/sale.types';

const r2 = (n: number) => Math.round(n * 100) / 100;

export interface ProblemaMargen {
  producto: string;
  precio: number;
  costo: number;
  precioMinimo: number;
  margen: number;
  margenMinimo: number;
}

/** Una parte de la cantidad vendida, tomada de un lote (o sin lote). */
interface Porcion {
  loteId: number | null;
  cantidad: number;
  costo: number;
}

/**
 * Registro de ventas compartido por /sales y /pospdv/sale (antes cada uno tenía
 * su copia y se comportaban distinto: el POS no revisaba el crédito).
 *
 * - PEPS por lote: reparte la cantidad entre lotes, primero el que caduca antes.
 * - Margen mínimo: abajo del margen del producto (o del general) pide PIN.
 * - Crédito: cliente obligatorio; si se pasa del límite pide PIN.
 * - Contado: los pagos deben cubrir el total.
 */
@Injectable()
export class VentaEngineService {
  constructor(
    private prisma: PrismaService,
    private supervisor: SupervisorService,
  ) {}

  /** Precio mínimo para no bajar del margen. Null si no hay costo (no se puede revisar). */
  static precioMinimo(costo: number, margenMinimo: number): number | null {
    if (costo <= 0) return null;
    const m = Math.min(Math.max(margenMinimo, 0), 99);
    return costo / (1 - m / 100);
  }

  /** Reparte `cantidad` entre los lotes, del más viejo al más nuevo. Lo que no alcance queda sin lote. */
  static repartirPeps(
    lotes: { id: number; cantidad_actual: unknown; costo_unitario: unknown }[],
    cantidad: number,
    costoBase: number,
  ): Porcion[] {
    const porciones: Porcion[] = [];
    let resta = cantidad;
    for (const lote of lotes) {
      if (resta <= 0.00001) break;
      const disponible = Number(lote.cantidad_actual);
      if (disponible <= 0) continue;
      const toma = Math.min(resta, disponible);
      const costoLote = Number(lote.costo_unitario);
      porciones.push({ loteId: lote.id, cantidad: toma, costo: costoLote > 0 ? costoLote : costoBase });
      resta -= toma;
    }
    // La existencia del inventario ya se validó; si los lotes no la cubren (datos
    // viejos sin lote), el resto sale sin lote para no frenar la caja.
    if (resta > 0.00001) porciones.push({ loteId: null, cantidad: resta, costo: costoBase });
    return porciones;
  }

  /**
   * Registra la venta. `almacenId` es de dónde sale la mercancía (por omisión, el
   * id de la sucursal, como siempre lo hizo la caja); la ruta de reparto pasa la
   * camioneta. Con `tx` corre dentro de la transacción de quien llama.
   */
  async registrar(
    dto: CreateSaleDto,
    userId: number,
    folio: string,
    opts: { almacenId?: number; tx?: Prisma.TransactionClient } = {},
  ) {
    if (!dto.items?.length) throw new BadRequestException('La venta no tiene productos');
    const esCredito = dto.tipoVenta === 'CREDITO';
    if (esCredito && !dto.clienteId) throw new BadRequestException('La venta a crédito necesita un cliente');
    const pagos = (dto.pagos || []).filter((p) => Number(p.monto) > 0);

    const almacenId = opts.almacenId ?? dto.sucursalId;
    const run = async (tx: Prisma.TransactionClient) => {
      const config = await tx.configuracionGeneral.findFirst();
      const margenGeneral = Number(config?.margenMinimo ?? 0);

      let subtotal = 0;
      let descuentoTotal = 0;
      let ivaTotal = 0;
      const detalles: DetalleCreateInput[] = [];
      const problemasMargen: ProblemaMargen[] = [];
      // Se crean después de la venta, para guardar su id en referenciaId.
      const movimientos: Prisma.MovimientoInventarioUncheckedCreateInput[] = [];

      for (const item of dto.items) {
        const producto = await tx.producto.findUnique({ where: { id: item.productoId } });
        if (!producto) throw new NotFoundException(`Producto ${item.productoId} no encontrado`);

        const [inv] = await tx.$queryRawUnsafe<any[]>(
          `SELECT * FROM "inventario" WHERE "producto_id" = $1 AND "almacen_id" = $2 FOR UPDATE`,
          item.productoId, almacenId,
        );
        if (!inv || Number(inv.existencia_actual) < item.cantidad) {
          throw new BadRequestException(
            `Stock insuficiente: ${producto.descripcionCorta}. Disponible: ${inv ? Number(inv.existencia_actual) : 0}`,
          );
        }
        const costoBase = Number(inv.ultimo_costo) || Number(inv.costo_promedio) || 0;

        let porciones: Porcion[] = [{ loteId: null, cantidad: item.cantidad, costo: costoBase }];
        if (producto.aplicaLote) {
          const lotes = await tx.$queryRawUnsafe<any[]>(
            `SELECT "id", "cantidad_actual", "costo_unitario" FROM "producto_lotes"
             WHERE "producto_id" = $1 AND "almacen_id" = $2 AND "estatus" = 'DISPONIBLE' AND "cantidad_actual" > 0
             ORDER BY "fecha_caducidad" ASC NULLS LAST, "fecha_ingreso" ASC, "id" ASC FOR UPDATE`,
            item.productoId, almacenId,
          );
          porciones = VentaEngineService.repartirPeps(lotes, item.cantidad, costoBase);
        }

        // Margen: precio neto (con descuento) contra el costo promedio de lo que sale.
        const descuentoItem = item.descuento || 0;
        const precioNeto = item.precioUnitario - descuentoItem / item.cantidad;
        const costoItem = porciones.reduce((s, p) => s + p.costo * p.cantidad, 0) / item.cantidad;
        const margenMinimo = producto.margenMinimo != null ? Number(producto.margenMinimo) : margenGeneral;
        const minimo = VentaEngineService.precioMinimo(costoItem, margenMinimo);
        if (minimo !== null && precioNeto < minimo - 0.005) {
          problemasMargen.push({
            producto: producto.descripcionCorta,
            precio: r2(precioNeto),
            costo: r2(costoItem),
            precioMinimo: r2(minimo),
            margen: precioNeto > 0 ? Math.round(((precioNeto - costoItem) / precioNeto) * 1000) / 10 : -100,
            margenMinimo,
          });
        }

        const tasaIva = Number(producto.iva) / 100;
        const existencia = Number(inv.existencia_actual);
        let vendido = 0;
        for (const p of porciones) {
          const bruto = item.precioUnitario * p.cantidad;
          const desc = descuentoItem * (p.cantidad / item.cantidad);
          const iva = (bruto - desc) * tasaIva;
          subtotal += bruto;
          descuentoTotal += desc;
          ivaTotal += iva;

          detalles.push({
            productoId: item.productoId,
            loteId: p.loteId,
            cantidad: p.cantidad,
            precioUnitario: item.precioUnitario,
            descuento: desc,
            iva: Number(producto.iva),
            subtotal: bruto - desc,
            total: bruto - desc + iva,
            costoUnitario: p.costo,
            utilidad: bruto - desc - p.costo * p.cantidad,
          });

          if (p.loteId) {
            await tx.$executeRawUnsafe(
              `UPDATE "producto_lotes" SET "cantidad_actual" = "cantidad_actual" - $1 WHERE "id" = $2`,
              p.cantidad, p.loteId,
            );
          }

          movimientos.push({
            productoId: item.productoId,
            almacenId,
            loteId: p.loteId,
            tipoMovimiento: 'SALIDA_VENTA',
            referenciaTipo: 'VENTA',
            cantidad: p.cantidad,
            costoUnitario: p.costo,
            costoTotal: p.costo * p.cantidad,
            existenciaAntes: existencia - vendido,
            existenciaDespues: existencia - vendido - p.cantidad,
            usuarioId: userId,
          });
          vendido += p.cantidad;
        }

        await tx.$executeRawUnsafe(
          `UPDATE "inventario" SET "existencia_actual" = "existencia_actual" - $1 WHERE "producto_id" = $2 AND "almacen_id" = $3`,
          item.cantidad, item.productoId, almacenId,
        );
      }

      const total = r2(subtotal - descuentoTotal + ivaTotal);
      const pagado = pagos.reduce((s, p) => s + Number(p.monto), 0);
      if (!esCredito && pagado < total - 0.01) {
        throw new BadRequestException(`Falta pagar $${r2(total - pagado).toFixed(2)}`);
      }
      const efectivo = pagos.filter((p) => p.metodoPago === 'EFECTIVO').reduce((s, p) => s + Number(p.monto), 0);
      const noEfectivo = pagado - efectivo;
      const cambio = r2(Math.max(0, efectivo - Math.max(0, total - noEfectivo)));

      // Crédito: lo que no se pagó hoy queda por cobrar.
      let cliente: Prisma.ClienteGetPayload<object> | null = null;
      const porCobrar = esCredito ? r2(Math.max(0, total - Math.min(pagado, total))) : 0;
      let excesoCredito = 0;
      if (esCredito) {
        cliente = await tx.cliente.findUnique({ where: { id: dto.clienteId! } });
        if (!cliente) throw new NotFoundException('Cliente no encontrado');
        if (cliente.estatus !== 'ACTIVO') throw new BadRequestException('El cliente no está activo');
        excesoCredito = r2(Number(cliente.saldoActual) + porCobrar - Number(cliente.limiteCredito));
      }

      // Una sola autorización cubre margen y crédito; se registra una por cada motivo.
      let autorizadoPorId: number | null = null;
      if (problemasMargen.length || excesoCredito > 0) {
        const partes: string[] = [];
        if (problemasMargen.length) {
          partes.push(
            'Precio abajo del margen mínimo: ' +
              problemasMargen
                .map((p) => `${p.producto} a $${p.precio.toFixed(2)} (mínimo $${p.precioMinimo.toFixed(2)})`)
                .join('; '),
          );
        }
        if (excesoCredito > 0) {
          partes.push(
            `El cliente se pasa $${excesoCredito.toFixed(2)} de su límite de crédito de $${Number(cliente!.limiteCredito).toFixed(2)}`,
          );
        }
        autorizadoPorId = await this.supervisor.aprobador(
          userId,
          dto.pinSupervisor,
          problemasMargen.length ? 'BAJO_MARGEN' : 'CREDITO_EXCEDIDO',
          partes.join('. '),
          { margen: problemasMargen, excesoCredito: excesoCredito > 0 ? excesoCredito : undefined },
        );
      }

      const venta = await tx.venta.create({
        data: {
          folio,
          sucursalId: dto.sucursalId,
          clienteId: dto.clienteId,
          usuarioId: userId,
          tipoVenta: dto.tipoVenta as any,
          subtotal: r2(subtotal),
          descuento: r2(descuentoTotal),
          iva: r2(ivaTotal),
          total,
          metodoPago: pagos.length === 1 ? (pagos[0].metodoPago as any) : pagos.length === 0 ? 'EFECTIVO' : 'MIXTO',
          detalles: { create: detalles },
          pagos: {
            create: pagos.map((p, idx) => ({
              metodoPago: p.metodoPago as any,
              referencia: p.referencia,
              monto: p.monto,
              // El cambio va en el primer pago en efectivo.
              cambio: p.metodoPago === 'EFECTIVO' && idx === pagos.findIndex((x) => x.metodoPago === 'EFECTIVO') ? cambio : 0,
            })),
          },
        },
        include: { detalles: { include: { producto: true } }, pagos: true, cliente: true },
      });

      await tx.movimientoInventario.createMany({
        data: movimientos.map((m) => ({ ...m, referenciaId: venta.id })),
      });

      if (esCredito && cliente && porCobrar > 0) {
        const vence = new Date();
        vence.setDate(vence.getDate() + cliente.diasCredito);
        await tx.cuentaCobrar.create({
          data: {
            ventaId: venta.id,
            clienteId: cliente.id,
            fechaVenta: new Date(),
            fechaVencimiento: vence,
            montoOriginal: porCobrar,
            saldoPendiente: porCobrar,
            diasCredito: cliente.diasCredito,
          },
        });
        await tx.cliente.update({ where: { id: cliente.id }, data: { saldoActual: { increment: porCobrar } } });
      }

      if (autorizadoPorId !== null) {
        const base = { solicitadoPorId: userId, autorizadoPorId, sucursalId: dto.sucursalId, referenciaTipo: 'VENTA', referenciaId: venta.id };
        for (const p of problemasMargen) {
          await this.supervisor.registrar(
            { ...base, accion: 'BAJO_MARGEN', monto: p.precio, detalle: `${p.producto}: precio $${p.precio.toFixed(2)}, costo $${p.costo.toFixed(2)}, margen ${p.margen}% (mínimo ${p.margenMinimo}%)` },
            tx,
          );
        }
        if (excesoCredito > 0) {
          await this.supervisor.registrar(
            { ...base, accion: 'CREDITO_EXCEDIDO', monto: excesoCredito, detalle: `Límite $${Number(cliente!.limiteCredito).toFixed(2)}, saldo anterior $${Number(cliente!.saldoActual).toFixed(2)}, venta a crédito $${porCobrar.toFixed(2)}` },
            tx,
          );
        }
      }

      return { ...venta, cambio };
    };
    return opts.tx ? run(opts.tx) : this.prisma.$transaction(run);
  }
}
