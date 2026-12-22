import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';

@Injectable()
export class PospdvService {
  private readonly logger = new Logger(PospdvService.name);
  constructor(
    private prisma: PrismaService,
    private tenantScope: TenantScopeService,
  ) {}

  // ==================== VENTA POS ====================

  async crearVenta(dto: any, userId: number) {
    const folio = await this.generarFolio('VT');

    return this.prisma.$transaction(async (tx) => {
      let subtotal = 0;
      let descuentoTotal = 0;
      let ivaTotal = 0;
      const detallesData: any[] = [];

      for (const item of dto.items) {
        const producto = await tx.producto.findUnique({ where: { id: item.productoId } });
        if (!producto) throw new NotFoundException(`Producto ${item.productoId} no encontrado`);

        const [inv] = await tx.$queryRawUnsafe<any[]>(
          `SELECT * FROM "inventario" WHERE "producto_id" = $1 AND "almacen_id" = $2 FOR UPDATE`,
          item.productoId, dto.sucursalId
        );
        if (!inv || Number(inv.existencia_actual) < item.cantidad) {
          throw new BadRequestException(`Stock insuficiente: ${producto.descripcionCorta}. Disponible: ${inv?.existencia_actual || 0}`);
        }

        let loteId: number | null = null;
        if (producto.aplicaLote) {
          const lote = await tx.$queryRawUnsafe<any[]>(
            `SELECT * FROM "producto_lotes" WHERE "producto_id" = $1 AND "almacen_id" = $2 AND "estatus" = 'DISPONIBLE' AND "cantidad_actual" > 0 ORDER BY "fecha_caducidad" ASC NULLS LAST LIMIT 1 FOR UPDATE`,
            item.productoId, dto.sucursalId
          );
          if (lote.length > 0) {
            loteId = lote[0].id;
            if (Number(lote[0].cantidad_actual) < item.cantidad) {
              throw new BadRequestException(`Stock insuficiente en lote para: ${producto.descripcionCorta}`);
            }
            await tx.$executeRawUnsafe(
              `UPDATE "producto_lotes" SET "cantidad_actual" = "cantidad_actual" - $1 WHERE "id" = $2`,
              item.cantidad, loteId
            );
          }
        }

        const ivaProd = Number(producto.iva) / 100;
        const itemSubtotal = item.precioUnitario * item.cantidad;
        const itemDescuento = item.descuento || 0;
        const itemIva = (itemSubtotal - itemDescuento) * ivaProd;

        subtotal += itemSubtotal;
        descuentoTotal += itemDescuento;
        ivaTotal += itemIva;

        const existAct = Number(inv.existencia_actual);
        const costo = Number(inv.ultimo_costo || 0);

        detallesData.push({
          productoId: item.productoId, loteId, cantidad: item.cantidad,
          precioUnitario: item.precioUnitario, descuento: itemDescuento,
          iva: Number(producto.iva), subtotal: itemSubtotal - itemDescuento,
          total: itemSubtotal - itemDescuento + itemIva,
          costoUnitario: costo, utilidad: (item.precioUnitario - costo) * item.cantidad,
        });

        await tx.$executeRawUnsafe(
          `UPDATE "inventario" SET "existencia_actual" = "existencia_actual" - $1 WHERE "producto_id" = $2 AND "almacen_id" = $3`,
          item.cantidad, item.productoId, dto.sucursalId
        );

        await tx.movimientoInventario.create({
          data: {
            productoId: item.productoId, almacenId: dto.sucursalId, loteId,
            tipoMovimiento: 'SALIDA_VENTA', referenciaTipo: 'VENTA',
            cantidad: item.cantidad, costoUnitario: costo,
            costoTotal: costo * item.cantidad,
            existenciaAntes: existAct, existenciaDespues: existAct - item.cantidad,
            usuarioId: userId,
          },
        });
      }

      const total = subtotal - descuentoTotal + ivaTotal;
      const cashTotal = dto.pagos.filter((p: any) => p.metodoPago === 'EFECTIVO').reduce((s: number, p: any) => s + p.monto, 0);
      const nonCash = dto.pagos.filter((p: any) => p.metodoPago !== 'EFECTIVO').reduce((s: number, p: any) => s + p.monto, 0);
      const cambio = Math.max(0, cashTotal - Math.max(0, total - nonCash));

      const venta = await tx.venta.create({
        data: {
          folio, sucursalId: dto.sucursalId, clienteId: dto.clienteId,
          usuarioId: userId, tipoVenta: dto.tipoVenta as any,
          subtotal: Math.round(subtotal * 100) / 100,
          descuento: Math.round(descuentoTotal * 100) / 100,
          iva: Math.round(ivaTotal * 100) / 100,
          total: Math.round(total * 100) / 100,
          metodoPago: dto.pagos.length === 1 ? dto.pagos[0].metodoPago as any : 'MIXTO',
          detalles: { create: detallesData },
          pagos: {
            create: dto.pagos.map((p: any, idx: number) => ({
              metodoPago: p.metodoPago as any, monto: p.monto,
              referencia: p.referencia, cambio: idx === 0 ? Math.round(cambio * 100) / 100 : 0,
            })),
          },
        },
        include: { detalles: { include: { producto: true } }, pagos: true, cliente: true },
      });

      if (dto.tipoVenta === 'CREDITO' && dto.clienteId) {
        await tx.cuentaCobrar.create({
          data: {
            ventaId: venta.id, clienteId: dto.clienteId,
            fechaVenta: new Date(), fechaVencimiento: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
            montoOriginal: Math.round(total * 100) / 100, saldoPendiente: Math.round(total * 100) / 100,
            diasCredito: 30, estatus: 'PENDIENTE',
          },
        });
        await tx.cliente.update({ where: { id: dto.clienteId }, data: { saldoActual: { increment: Math.round(total * 100) / 100 } } });
      }

      this.logger.log(`POS: ${venta.folio} - Cambio: $${Math.round(cambio * 100) / 100}`);
      return { ...venta, cambio: Math.round(cambio * 100) / 100 };
    });
  }

  async buscarProductos(query: string) {
    return this.prisma.producto.findMany({
      where: {
        estatus: 'ACTIVO',
        OR: [
          { codigoBarras: { contains: query } },
          { codigoInterno: { contains: query, mode: 'insensitive' } },
          { descripcionCorta: { contains: query, mode: 'insensitive' } },
        ],
      },
      select: {
        id: true, codigoInterno: true, codigoBarras: true, descripcionCorta: true,
        precioMenudeo: true, precioMayoreo: true, iva: true,
        inventario: { select: { existenciaActual: true }, where: { almacenId: 1 } },
      },
      take: 20,
    });
  }

  async buscarClientes(query: string) {
    return this.prisma.cliente.findMany({
      where: {
        OR: [
          { razonSocial: { contains: query, mode: 'insensitive' } },
          { rfc: { contains: query, mode: 'insensitive' } },
          { codigo: { contains: query } },
        ],
      },
      select: { id: true, codigo: true, razonSocial: true, rfc: true, saldoActual: true, diasCredito: true },
      take: 10,
    });
  }

  // ==================== TICKET ====================

  async generarTicket(ventaId: number, formato: 'thermal' | 'html' = 'html') {
    const venta = await this.prisma.venta.findUnique({
      where: { id: ventaId },
      include: {
        detalles: { include: { producto: true } }, cliente: true, pagos: true,
        vendedor: { select: { nombre: true } }, sucursal: true,
        cfdiComplemento: { select: { uuid: true }, take: 1, orderBy: { id: 'desc' } },
      },
    });
    if (!venta) throw new NotFoundException('Venta no encontrada');

    const config = await this.prisma.configuracionGeneral.findFirst();
    const empresa = config?.empresaNombre || 'ERP Abarrotes';

    if (formato === 'thermal') {
      return this.ticketThermal(venta, empresa);
    }
    return this.ticketHtml(venta, empresa, config);
  }

  private ticketThermal(venta: any, empresa: string) {
    const w = 42;
    const c = (t: string) => t.padStart(Math.floor((w + t.length) / 2)).padEnd(w);
    const l: string[] = [];
    l.push(c(empresa));
    l.push(c(venta.sucursal?.nombre || ''));
    l.push('='.repeat(w));
    l.push(`Folio: ${venta.folio}  Fecha: ${new Date(venta.createdAt).toLocaleDateString('es-MX')}`);
    l.push(`Cliente: ${venta.cliente?.razonSocial || 'PUBLICO EN GENERAL'}`);
    l.push('-'.repeat(w));
    l.push('PRODUCTO            CANT   PRECIO   TOTAL');
    for (const d of venta.detalles) {
      const n = (d.producto?.descripcionCorta || '').substring(0, 18).padEnd(18);
      l.push(`${n} ${String(Number(d.cantidad)).padStart(4)} ${Number(d.precioUnitario).toFixed(2).padStart(7)} ${Number(d.total).toFixed(2).padStart(7)}`);
    }
    l.push('='.repeat(w));
    l.push(`TOTAL: $${Number(venta.total).toFixed(2).padStart(w - 8)}`);
    l.push('');
    l.push(c('GRACIAS POR SU COMPRA'));
    l.push('');
    return l.join('\n');
  }

  private ticketHtml(venta: any, empresa: string, config: any) {
    return `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>
body{font-family:monospace;font-size:11px;width:300px;margin:0 auto;padding:10px}
.c{text-align:center}.l{border-top:1px dashed #000;margin:3px 0}
.t{font-size:14px;font-weight:bold}
@media print{body{width:100%}}</style></head><body>
<div class="c"><b>${empresa}</b></div><div class="c">${venta.sucursal?.nombre||''}</div>
<div class="l"></div>
<div>Folio: ${venta.folio}</div>
<div>Fecha: ${new Date(venta.createdAt).toLocaleString('es-MX')}</div>
<div>Cliente: ${venta.cliente?.razonSocial||'PUBLICO EN GENERAL'}</div>
<div class="l"></div>
${venta.detalles.map((d:any)=>`<div>${d.producto?.descripcionCorta} x${d.cantidad} $${d.total}</div>`).join('')}
<div class="l"></div>
${venta.pagos?.map((p:any)=>`<div>${p.metodoPago}: $${p.monto}</div>`).join('')||''}
<div class="l"></div><div class="t">TOTAL: $${Number(venta.total).toFixed(2)}</div>
<div class="c">GRACIAS POR SU COMPRA</div></body></html>`;
  }

  // ==================== CORTES DE CAJA ====================

  async listarCortes(query: any, tenantId?: number | null) {
    const page = query.page || 1; const limit = query.limit || 20;
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    const where: any = {};
    this.tenantScope.applyScope(where, sucursalIds);

    const [data, total] = await Promise.all([
      this.prisma.corteCaja.findMany({ where, skip: (page - 1) * limit, take: limit, orderBy: { id: 'desc' }, include: { sucursal: true } }),
      this.prisma.corteCaja.count({ where }),
    ]);
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async corteActual(sucursalId: number, tenantId?: number | null) {
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    if (sucursalIds !== null && !sucursalIds.includes(Number(sucursalId))) return null;

    return this.prisma.corteCaja.findFirst({
      where: { sucursalId, estatus: 'ABIERTO' },
      include: { sucursal: true },
    });
  }

  async abrirCorte(dto: { sucursalId: number; montoInicial: number }, userId: number) {
    const abierto = await this.corteActual(dto.sucursalId);
    if (abierto) throw new BadRequestException('Ya existe un corte abierto para esta sucursal');
    return this.prisma.corteCaja.create({
      data: { sucursalId: dto.sucursalId, usuarioId: userId, montoInicial: dto.montoInicial },
    });
  }

  async cerrarCorte(id: number, dto: { montoReal: number; observaciones?: string }, userId: number) {
    const corte = await this.prisma.corteCaja.findUnique({ where: { id } });
    if (!corte || corte.estatus === 'CERRADO') throw new BadRequestException('Corte no encontrado o ya cerrado');

    const ventas = await this.prisma.venta.findMany({
      where: { sucursalId: corte.sucursalId, createdAt: { gte: corte.fechaApertura }, estatus: 'COMPLETADA' },
      include: { pagos: true },
    });

    let efvo = 0, tjta = 0, transf = 0;
    for (const v of ventas) {
      for (const p of v.pagos) {
        if (p.metodoPago === 'EFECTIVO') efvo += Number(p.monto);
        else if (p.metodoPago.includes('TARJETA')) tjta += Number(p.monto);
        else if (p.metodoPago === 'TRANSFERENCIA') transf += Number(p.monto);
      }
    }

    const totalVentas = efvo + tjta + transf;
    const esperado = Number(corte.montoInicial) + efvo;
    const diferencia = dto.montoReal - esperado;

    return this.prisma.corteCaja.update({
      where: { id },
      data: {
        fechaCierre: new Date(), estatus: 'CERRADO',
        montoVentasEfectivo: efvo, montoVentasTarjeta: tjta, montoVentasTransferencia: transf,
        montoTotalVentas: totalVentas, montoEsperado: esperado,
        montoReal: dto.montoReal, diferencia, observaciones: dto.observaciones,
      },
    });
  }

  // ==================== RETIROS Y ENTRADAS DE EFECTIVO ====================

  async retiro(data: { corteId: number; monto: number; motivo?: string }, userId: number) {
    const corte = await this.prisma.corteCaja.findUnique({ where: { id: data.corteId } });
    if (!corte || corte.estatus === 'CERRADO') throw new BadRequestException('Corte no encontrado o cerrado');
    return this.prisma.corteMovimiento.create({
      data: { corteId: data.corteId, tipo: 'RETIRO', monto: data.monto, motivo: data.motivo, usuarioId: userId },
    });
  }

  async entrada(data: { corteId: number; monto: number; motivo?: string }, userId: number) {
    const corte = await this.prisma.corteCaja.findUnique({ where: { id: data.corteId } });
    if (!corte || corte.estatus === 'CERRADO') throw new BadRequestException('Corte no encontrado o cerrado');
    return this.prisma.corteMovimiento.create({
      data: { corteId: data.corteId, tipo: 'ENTRADA', monto: data.monto, motivo: data.motivo, usuarioId: userId },
    });
  }

  async getMovimientosCorte(corteId: number) {
    return this.prisma.corteMovimiento.findMany({
      where: { corteId },
      include: { usuario: { select: { nombre: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  // ==================== REPORTE X / Z ====================

  async reporteX(sucursalId: number, tenantId?: number | null) {
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    if (sucursalIds !== null && !sucursalIds.includes(Number(sucursalId))) {
      throw new BadRequestException('No hay corte abierto');
    }

    const corte = await this.prisma.corteCaja.findFirst({ where: { sucursalId, estatus: 'ABIERTO' } });
    if (!corte) throw new BadRequestException('No hay corte abierto');

    const ventas = await this.prisma.venta.findMany({
      where: { sucursalId, createdAt: { gte: corte.fechaApertura }, estatus: 'COMPLETADA' },
      include: { pagos: true },
    });

    let efvo = 0, tjta = 0, transf = 0;
    for (const v of ventas) for (const p of v.pagos) {
      if (p.metodoPago === 'EFECTIVO') efvo += Number(p.monto);
      else if (p.metodoPago.includes('TARJETA')) tjta += Number(p.monto);
      else if (p.metodoPago === 'TRANSFERENCIA') transf += Number(p.monto);
    }

    const movs = await this.prisma.corteMovimiento.findMany({ where: { corteId: corte.id } });
    const retiros = movs.filter((m) => m.tipo === 'RETIRO').reduce((s, m) => s + Number(m.monto), 0);
    const entradas = movs.filter((m) => m.tipo === 'ENTRADA').reduce((s, m) => s + Number(m.monto), 0);

    return {
      corte: { id: corte.id, abierto: corte.fechaApertura, inicial: Number(corte.montoInicial) },
      ventas: { efectivo: efvo, tarjeta: tjta, transferencia: transf, total: efvo + tjta + transf, operaciones: ventas.length },
      movimientos: { retiros, entradas, balance: entradas - retiros },
      efectivoEsperado: Number(corte.montoInicial) + efvo + entradas - retiros,
    };
  }

  // ==================== HOLD / RECALL VENTA ====================

  async holdVenta(dto: any, userId: number) {
    const holdId = `HOLD-${Date.now().toString(36).toUpperCase()}`;
    await this.prisma.holdVenta.create({
      data: { holdId, data: JSON.stringify(dto), usuarioId: userId },
    });
    return { holdId, message: 'Venta pausada' };
  }

  async getHoldVentas(userId: number) {
    const holds = await this.prisma.holdVenta.findMany({
      where: { usuarioId: userId }, orderBy: { createdAt: 'desc' }, take: 10,
    });
    return holds.map((h) => ({ id: h.holdId, data: JSON.parse(h.data), createdAt: h.createdAt }));
  }

  async recallHold(holdId: string) {
    const hold = await this.prisma.holdVenta.findUnique({ where: { holdId } });
    if (!hold) throw new NotFoundException('Venta pausada no encontrada');
    await this.prisma.holdVenta.delete({ where: { holdId } });
    return { data: JSON.parse(hold.data) };
  }

  // ==================== PRODUCTOS RAPIDOS ====================

  async productosRapidos() {
    const top = await this.prisma.ventaDetalle.groupBy({
      by: ['productoId'], _sum: { cantidad: true }, orderBy: { _sum: { cantidad: 'desc' } }, take: 12,
    });
    const ids = top.map((t) => t.productoId);
    return this.prisma.producto.findMany({
      where: { id: { in: ids }, estatus: 'ACTIVO' },
      select: { id: true, codigoInterno: true, descripcionCorta: true, precioMenudeo: true, precioMayoreo: true, iva: true },
    });
  }

  async productosSugeridos(productoId: number) {
    const cats = await this.prisma.ventaDetalle.findMany({
      where: { productoId }, select: { ventaId: true }, take: 20,
    });
    const ventaIds = [...new Set(cats.map((c) => c.ventaId))];
    if (ventaIds.length === 0) return [];
    const related = await this.prisma.ventaDetalle.groupBy({
      by: ['productoId'], where: { ventaId: { in: ventaIds }, productoId: { not: productoId } },
      _count: true, orderBy: { _count: { productoId: 'desc' } }, take: 5,
    });
    const ids = related.map((r) => r.productoId);
    return this.prisma.producto.findMany({
      where: { id: { in: ids } },
      select: { id: true, descripcionCorta: true, precioMenudeo: true },
    });
  }

  // ==================== CLIENTE RAPIDO ====================

  async crearClienteRapido(data: { nombre: string; rfc?: string; telefono?: string }) {
    const codigo = `CLI-${Date.now().toString(36).toUpperCase()}`;
    return this.prisma.cliente.create({
      data: {
        codigo, razonSocial: data.nombre, rfc: data.rfc || 'XAXX010101000',
        contactoTelefono: data.telefono, diasCredito: 0, limiteCredito: 0,
      },
      select: { id: true, codigo: true, razonSocial: true },
    });
  }

  // ==================== NOTA DE VENTA (Remision directa) ====================

  async notaVenta(dto: any, userId: number) {
    const folio = `NV-${Date.now().toString(36).toUpperCase()}`;
    let subtotal = 0;
    const detalles = [];
    for (const d of dto.items) {
      const prod = await this.prisma.producto.findUnique({ where: { id: d.productoId } });
      if (!prod) throw new NotFoundException(`Producto ${d.productoId} no encontrado`);
      const sub = d.cantidad * (d.precioUnitario || Number(prod.precioMenudeo));
      subtotal += sub;
      detalles.push({ productoId: d.productoId, cantidad: d.cantidad, precioUnitario: d.precioUnitario || Number(prod.precioMenudeo), subtotal: sub });
    }
    return this.prisma.remision.create({
      data: {
        folio, clienteId: dto.clienteId, sucursalId: dto.sucursalId || 1,
        usuarioId: userId, subtotal, iva: subtotal * 0.16, total: subtotal * 1.16,
        direccionEntrega: dto.direccionEntrega, estatus: 'PENDIENTE',
        detalles: { create: detalles },
      },
      include: { detalles: { include: { producto: true } } },
    });
  }

  // ==================== DEVOLUCION DIRECTA POS ====================

  async devolucionPos(dto: { ventaId: number; items: { productoId: number; cantidad: number }[]; motivo: string }, userId: number) {
    const venta = await this.prisma.venta.findUnique({ where: { id: dto.ventaId }, include: { detalles: { where: { productoId: { in: dto.items.map((i) => i.productoId) } } } } });
    if (!venta) throw new NotFoundException('Venta no encontrada');

    const folio = await this.generarFolioDevolucion();
    let subtotal = 0;
    const dets = [];
    for (const item of dto.items) {
      const vd = venta.detalles.find((d) => d.productoId === item.productoId);
      if (!vd) throw new BadRequestException(`Producto ${item.productoId} no esta en la venta`);
      const sub = item.cantidad * Number(vd.precioUnitario);
      subtotal += sub;
      dets.push({ ventaDetalleId: vd.id, productoId: item.productoId, cantidad: item.cantidad, precioUnitario: vd.precioUnitario, subtotal: sub });

      await this.prisma.$executeRawUnsafe(
        `UPDATE "inventario" SET "existencia_actual" = "existencia_actual" + $1 WHERE "producto_id" = $2`,
        item.cantidad, item.productoId
      );
    }

    const dev = await this.prisma.devolucion.create({
      data: {
        folio, ventaId: dto.ventaId, usuarioId: userId, motivo: dto.motivo,
        subtotal, iva: subtotal * 0.16, total: subtotal * 1.16,
        detalles: { create: dets },
      },
    });

    await this.prisma.venta.update({ where: { id: dto.ventaId }, data: { estatus: 'CANCELADA', motivoCancelacion: dto.motivo } });

    return dev;
  }

  private async generarFolioDevolucion(): Promise<string> {
    const y = new Date().getFullYear().toString().slice(-2);
    const last = await this.prisma.devolucion.findFirst({ orderBy: { id: 'desc' } });
    let c = 1;
    if (last && last.folio) {
      const parts = last.folio.split('-');
      if (parts.length >= 3) c = parseInt(parts[2], 10) + 1;
    }
    return `DEV-${y}-${c.toString().padStart(6, '0')}`;
  }

  private async generarFolio(prefijo: string): Promise<string> {
    const y = new Date().getFullYear().toString();
    const m = (new Date().getMonth() + 1).toString().padStart(2, '0');
    const last = await this.prisma.venta.findFirst({
      where: { folio: { startsWith: `${prefijo}-${y}${m}-` } }, orderBy: { id: 'desc' },
    });
    let c = 1;
    if (last) c = parseInt(last.folio.split('-')[2], 10) + 1;
    return `${prefijo}-${y}${m}-${c.toString().padStart(6, '0')}`;
  }
}
