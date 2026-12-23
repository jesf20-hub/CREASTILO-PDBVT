import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SupervisorService } from '../common/services/supervisor.service';
import { CreateSaleDto } from './dto/sale.dto';
import { DetalleCreateInput } from './interfaces/sale.types';
import { diaDeColumna, hoy } from '../common/utils/fechas';
import { AHORA_UTC, sacarDeLote } from '../common/utils/lotes-sql';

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
   * Revisa que un paquete se pueda vender hoy (ADR-014), como el ComboService del CRM:
   * dentro de su vigencia, sin pasar del máximo por venta y con componentes.
   */
  static validarPaquete(
    paquete: { descripcionCorta: string; paqueteDesde?: Date | null; paqueteHasta?: Date | null; paqueteMaxPorVenta?: unknown },
    componentes: number,
    cantidadEnLaVenta: number,
    dia: string,
  ) {
    const nombre = paquete.descripcionCorta;
    const fmt = (d: Date) => diaDeColumna(d).split('-').reverse().join('/');
    if (paquete.paqueteDesde && dia < diaDeColumna(paquete.paqueteDesde)) {
      throw new BadRequestException(`El paquete "${nombre}" empieza a venderse el ${fmt(paquete.paqueteDesde)}`);
    }
    if (paquete.paqueteHasta && dia > diaDeColumna(paquete.paqueteHasta)) {
      throw new BadRequestException(`El paquete "${nombre}" ya no está vigente (terminó el ${fmt(paquete.paqueteHasta)})`);
    }
    const max = paquete.paqueteMaxPorVenta != null ? Number(paquete.paqueteMaxPorVenta) : null;
    if (max !== null && cantidadEnLaVenta > max + 1e-9) {
      throw new BadRequestException(`Del paquete "${nombre}" se venden como máximo ${max} por venta`);
    }
    if (componentes === 0) throw new BadRequestException(`El paquete "${nombre}" no tiene productos`);
  }

  /**
   * Saca `cantidad` de un producto del almacén: bloquea su existencia, reparte por PEPS
   * entre lotes, descuenta y anota el movimiento de cada porción (referenciaId se pone al
   * crear la venta).
   */
  private async sacar(
    tx: Prisma.TransactionClient,
    productoId: number,
    cantidad: number,
    almacenId: number,
    userId: number,
    movimientos: Prisma.MovimientoInventarioUncheckedCreateInput[],
    observaciones?: string,
  ): Promise<Porcion[]> {
    const producto = await tx.producto.findUnique({ where: { id: productoId }, select: { descripcionCorta: true, aplicaLote: true, esCompuesto: true } });
    if (!producto) throw new NotFoundException(`Producto ${productoId} no encontrado`);
    if (producto.esCompuesto) throw new BadRequestException(`${producto.descripcionCorta} es un paquete: no puede ser componente de otro paquete`);
    const [inv] = await tx.$queryRawUnsafe<any[]>(
      `SELECT * FROM "inventario" WHERE "producto_id" = $1 AND "almacen_id" = $2 FOR UPDATE`,
      productoId, almacenId,
    );
    if (!inv || Number(inv.existencia_actual) < cantidad - 1e-9) {
      throw new BadRequestException(
        `Stock insuficiente: ${producto.descripcionCorta}. Disponible: ${inv ? Number(inv.existencia_actual) : 0}${observaciones ? ` (${observaciones})` : ''}`,
      );
    }
    const costoBase = Number(inv.ultimo_costo) || Number(inv.costo_promedio) || 0;

    let porciones: Porcion[] = [{ loteId: null, cantidad, costo: costoBase }];
    if (producto.aplicaLote) {
      const lotes = await tx.$queryRawUnsafe<any[]>(
        `SELECT "id", "cantidad_actual", "costo_unitario" FROM "producto_lotes"
         WHERE "producto_id" = $1 AND "almacen_id" = $2 AND "estatus" = 'DISPONIBLE' AND "cantidad_actual" > 0
         ORDER BY "fecha_caducidad" ASC NULLS LAST, "fecha_ingreso" ASC, "id" ASC FOR UPDATE`,
        productoId, almacenId,
      );
      porciones = VentaEngineService.repartirPeps(lotes, cantidad, costoBase);
    }

    const existencia = Number(inv.existencia_actual);
    let vendido = 0;
    for (const p of porciones) {
      if (p.loteId) {
        await sacarDeLote(tx, p.loteId, p.cantidad);
      }
      movimientos.push({
        productoId,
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
        ...(observaciones ? { observaciones } : {}),
      });
      vendido += p.cantidad;
    }
    await tx.$executeRawUnsafe(
      `UPDATE "inventario" SET "existencia_actual" = "existencia_actual" - $1, "updated_at" = ${AHORA_UTC} WHERE "producto_id" = $2 AND "almacen_id" = $3`,
      cantidad, productoId, almacenId,
    );
    return porciones;
  }

  /**
   * Almacén del que vende la caja de una sucursal: su almacén PRINCIPAL activo (o, si no
   * tiene, otro suyo que no sea camioneta). Antes se tomaba el almacén con el mismo id
   * que la sucursal, que sólo es cierto en la sucursal 1; en la 2 era la camioneta de
   * otra sucursal. Sin almacenes propios se conserva lo de antes. Ver ADR-014.
   */
  async almacenDeLaCaja(db: Pick<Prisma.TransactionClient, 'almacen'>, sucursalId: number): Promise<number> {
    return almacenDeLaSucursal(db, sucursalId);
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

    const almacenId = opts.almacenId ?? (await this.almacenDeLaCaja(opts.tx ?? this.prisma, dto.sucursalId));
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

      // Cuánto de cada producto lleva la venta: el máximo de un paquete es por venta.
      const totalPorProducto = new Map<number, number>();
      for (const it of dto.items) totalPorProducto.set(it.productoId, (totalPorProducto.get(it.productoId) ?? 0) + it.cantidad);
      const dia = hoy();

      for (const item of dto.items) {
        const producto = await tx.producto.findUnique({ where: { id: item.productoId } });
        if (!producto) throw new NotFoundException(`Producto ${item.productoId} no encontrado`);

        // Un paquete no tiene existencia propia: salen sus componentes (ADR-014).
        let salidas: { productoId: number; cantidad: number }[] = [{ productoId: producto.id, cantidad: item.cantidad }];
        if (producto.esCompuesto) {
          const comps = await tx.productoComponente.findMany({ where: { productoPadreId: producto.id }, orderBy: { id: 'asc' } });
          VentaEngineService.validarPaquete(producto, comps.length, totalPorProducto.get(producto.id) ?? item.cantidad, dia);
          salidas = comps.map((c) => ({ productoId: c.productoComponenteId, cantidad: item.cantidad * Number(c.cantidad) }));
        }
        const sacado: { productoId: number; porciones: Porcion[] }[] = [];
        for (const s of salidas) {
          const porciones = await this.sacar(tx, s.productoId, s.cantidad, almacenId, userId, movimientos,
            producto.esCompuesto ? `Paquete ${producto.descripcionCorta}` : undefined);
          sacado.push({ productoId: s.productoId, porciones });
        }

        // Margen: precio neto (con descuento) contra el costo de lo que sale.
        const descuentoItem = item.descuento || 0;
        const precioNeto = item.precioUnitario - descuentoItem / item.cantidad;
        const costoTotal = sacado.reduce((s, x) => s + x.porciones.reduce((t, p) => t + p.costo * p.cantidad, 0), 0);
        const costoItem = costoTotal / item.cantidad;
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
        // Un renglón por lote para un producto normal; uno solo para el paquete, con sus componentes.
        const lineas: { loteId: number | null; cantidad: number; costo: number }[] = producto.esCompuesto
          ? [{ loteId: null, cantidad: item.cantidad, costo: costoItem }]
          : sacado[0].porciones;
        for (const p of lineas) {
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
            ...(producto.esCompuesto
              ? {
                  componentes: {
                    create: sacado.flatMap((x) => x.porciones.map((q) => ({ productoId: x.productoId, loteId: q.loteId, cantidad: q.cantidad, costoUnitario: q.costo }))),
                  },
                }
              : {}),
          });
        }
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
          // De dónde salió: cancelar y devolver regresan ahí (ADR-014).
          almacenId,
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

/**
 * Almacén del que vende una sucursal: su PRINCIPAL activo (o, si no tiene, otro suyo que no
 * sea camioneta). Sin almacenes propios, el de su mismo id, como antes (ADR-014).
 */
export async function almacenDeLaSucursal(db: Pick<Prisma.TransactionClient, 'almacen'>, sucursalId: number): Promise<number> {
  const propios = await db.almacen.findMany({
    where: { sucursalId, activo: true, tipo: { not: 'VEHICULO' } },
    select: { id: true, tipo: true }, orderBy: { id: 'asc' },
  });
  return (propios.find((a) => a.tipo === 'PRINCIPAL') ?? propios[0])?.id ?? sucursalId;
}
