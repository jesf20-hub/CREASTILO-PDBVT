import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { almacenDeVenta, regresarDetalle, Regreso } from '../sales/inventario-venta';
import { condicionDe, darDeBajaLoDevuelto } from '../devoluciones/merma-devolucion';
import { aplicarDevolucionACredito } from '../devoluciones/credito-devolucion';
import { c, p } from '../common/utils/fechas';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { SupervisorService } from '../common/services/supervisor.service';
import { InventarioLotesService, siguienteFolio } from '../common/services/inventario-lotes.service';
import { VentaEngineService } from '../sales/venta-engine.service';
import { CreateSaleDto } from '../sales/dto/sale.dto';
import { RetiroDto, DevolucionPosDto } from './dto/pospdv.dto';

@Injectable()
export class PospdvService {
  private readonly logger = new Logger(PospdvService.name);
  constructor(
    private prisma: PrismaService,
    private tenantScope: TenantScopeService,
    private ventaEngine: VentaEngineService,
    private supervisor: SupervisorService,
    private lotes: InventarioLotesService,
  ) {}

  // ==================== VENTA POS ====================

  async crearVenta(dto: CreateSaleDto, userId: number) {
    const folio = await this.generarFolio('VT');
    const venta = await this.ventaEngine.registrar(dto, userId, folio);
    this.logger.log(`POS: ${venta.folio} - Cambio: $${venta.cambio}`);
    return venta;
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
        precioMenudeo: true, precioMayoreo: true, iva: true, esCompuesto: true, ventaPorPeso: true,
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

  /** Ticket de 80 mm (42 columnas) o 58 mm (32), el ancho del rollo de cada caja (ADR-014). */
  async generarTicket(ventaId: number, formato: 'thermal' | 'html' = 'html', ancho: 58 | 80 = 80) {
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
      return this.ticketThermal(venta, empresa, ancho);
    }
    return this.ticketHtml(venta, empresa, config, ancho);
  }

  private ticketThermal(venta: any, empresa: string, ancho: 58 | 80 = 80) {
    const w = ancho === 58 ? 32 : 42;
    const nom = w - 24;
    const corta = (t: string) => String(t ?? '').substring(0, w);
    const c = (t: string) => { const x = corta(t); return x.padStart(Math.floor((w + x.length) / 2)).padEnd(w); };
    const l: string[] = [];
    l.push(c(empresa));
    l.push(c(venta.sucursal?.nombre || ''));
    l.push('='.repeat(w));
    const fecha = new Date(venta.createdAt).toLocaleDateString('es-MX');
    const folio = `Folio: ${venta.folio}`;
    // En 58 mm no caben folio y fecha en un renglón.
    if (folio.length + fecha.length + 9 <= w) l.push(`${folio}  Fecha: ${fecha}`);
    else { l.push(corta(folio)); l.push(corta(`Fecha: ${fecha}`)); }
    l.push(corta(`Cliente: ${venta.cliente?.razonSocial || 'PUBLICO EN GENERAL'}`));
    l.push('-'.repeat(w));
    l.push('PRODUCTO'.padEnd(nom) + '  CANT' + '   PRECIO' + '    TOTAL');
    for (const d of venta.detalles) {
      const n = (d.producto?.descripcionCorta || '').substring(0, nom).padEnd(nom);
      const cant = Number(d.cantidad) % 1 ? Number(d.cantidad).toFixed(3) : String(Number(d.cantidad));
      l.push(`${n}${cant.padStart(6)}${Number(d.precioUnitario).toFixed(2).padStart(9)}${Number(d.total).toFixed(2).padStart(9)}`.slice(0, w));
    }
    l.push('='.repeat(w));
    l.push(corta(`TOTAL: $${Number(venta.total).toFixed(2).padStart(w - 8)}`));
    l.push('');
    l.push(c('GRACIAS POR SU COMPRA'));
    l.push('');
    return l.join('\n');
  }

  private ticketHtml(venta: any, empresaTxt: string, config: any, ancho: 58 | 80 = 80) {
    // Se imprime en una ventana: el texto va escapado.
    const e = (t: unknown) => String(t ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));
    const empresa = e(empresaTxt);
    const cant = (n: unknown) => (Number(n) % 1 ? Number(n).toFixed(3) : String(Number(n)));
    return `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>
@page{size:${ancho}mm auto;margin:0}
body{font-family:monospace;font-size:${ancho === 58 ? 10 : 11}px;width:${ancho === 58 ? 48 : 72}mm;margin:0 auto;padding:2mm}
.c{text-align:center}.l{border-top:1px dashed #000;margin:3px 0}
.t{font-size:14px;font-weight:bold}
@media print{body{width:100%}}</style></head><body>
<div class="c"><b>${empresa}</b></div><div class="c">${e(venta.sucursal?.nombre)}</div>
<div class="l"></div>
<div>Folio: ${e(venta.folio)}</div>
<div>Fecha: ${new Date(venta.createdAt).toLocaleString('es-MX')}</div>
<div>Cliente: ${e(venta.cliente?.razonSocial||'PUBLICO EN GENERAL')}</div>
<div class="l"></div>
${venta.detalles.map((d:any)=>`<div>${e(d.producto?.descripcionCorta)} x${cant(d.cantidad)} $${Number(d.total).toFixed(2)}</div>`).join('')}
<div class="l"></div>
${venta.pagos?.map((p:any)=>`<div>${e(p.metodoPago)}: $${Number(p.monto).toFixed(2)}</div>`).join('')||''}
<div class="l"></div><div class="t">TOTAL: $${Number(venta.total).toFixed(2)}</div>
<div class="c">GRACIAS POR SU COMPRA</div></body></html>`;
  }

  // ==================== CORTES DE CAJA ====================

  async listarCortes(query: any, tenantId?: number | null) {
    const page = Number(query.page) || 1; const limit = Number(query.limit) || 20;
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

    const e = await this.calcularEfectivo(corte);
    const diferencia = dto.montoReal - e.esperado;

    return this.prisma.corteCaja.update({
      where: { id },
      data: {
        fechaCierre: new Date(), estatus: 'CERRADO',
        montoVentasEfectivo: e.efectivo, montoVentasTarjeta: e.tarjeta, montoVentasTransferencia: e.transferencia,
        montoTotalVentas: e.efectivo + e.tarjeta + e.transferencia, montoEsperado: e.esperado,
        montoReal: dto.montoReal, diferencia, observaciones: dto.observaciones,
      },
    });
  }

  /**
   * Efectivo de un corte. Antes el cierre no restaba retiros ni sumaba entradas, y
   * contaba lo que el cliente entregaba sin quitar el cambio.
   */
  private async calcularEfectivo(corte: { id: number; sucursalId: number; fechaApertura: Date; montoInicial: unknown }) {
    const ventas = await this.prisma.venta.findMany({
      where: { sucursalId: corte.sucursalId, createdAt: { gte: corte.fechaApertura }, estatus: 'COMPLETADA' },
      include: { pagos: true },
    });
    let efectivo = 0, tarjeta = 0, transferencia = 0;
    for (const v of ventas) for (const p of v.pagos) {
      if (p.metodoPago === 'EFECTIVO') efectivo += Number(p.monto) - Number(p.cambio || 0);
      else if (p.metodoPago.includes('TARJETA')) tarjeta += Number(p.monto);
      else if (p.metodoPago === 'TRANSFERENCIA') transferencia += Number(p.monto);
    }
    const movs = await this.prisma.corteMovimiento.findMany({ where: { corteId: corte.id } });
    const retiros = movs.filter((m) => m.tipo === 'RETIRO').reduce((s, m) => s + Number(m.monto), 0);
    const entradas = movs.filter((m) => m.tipo === 'ENTRADA').reduce((s, m) => s + Number(m.monto), 0);
    const r = (n: number) => Math.round(n * 100) / 100;
    return {
      efectivo: r(efectivo), tarjeta: r(tarjeta), transferencia: r(transferencia),
      operaciones: ventas.length, retiros: r(retiros), entradas: r(entradas),
      esperado: r(Number(corte.montoInicial) + efectivo + entradas - retiros),
    };
  }

  /** Efectivo en caja contra el límite configurado; la caja avisa cuando hay que hacer un retiro. */
  async estadoEfectivo(sucursalId: number, tenantId?: number | null) {
    const corte = await this.corteActual(sucursalId, tenantId);
    if (!corte) return { corteId: null, efectivoEnCaja: 0, limite: null, excede: false };
    const e = await this.calcularEfectivo(corte);
    const config = await this.prisma.configuracionGeneral.findFirst();
    const limite = config?.limiteEfectivoCaja != null ? Number(config.limiteEfectivoCaja) : null;
    return {
      corteId: corte.id,
      efectivoEnCaja: e.esperado,
      limite,
      excede: limite !== null && limite > 0 && e.esperado > limite,
    };
  }

  // ==================== RETIROS Y ENTRADAS DE EFECTIVO ====================

  /** Retiro de efectivo: siempre con autorización de supervisor y sin sacar más de lo que hay. */
  async retiro(data: RetiroDto, userId: number) {
    const corte = await this.prisma.corteCaja.findUnique({ where: { id: data.corteId } });
    if (!corte || corte.estatus === 'CERRADO') throw new BadRequestException('Corte no encontrado o cerrado');
    if (!(data.monto > 0)) throw new BadRequestException('El monto debe ser mayor a cero');

    const motivo = await this.resolverMotivo('RETIRO', data.motivoId, data.motivo);
    const { esperado } = await this.calcularEfectivo(corte);
    if (data.monto > esperado + 0.005) {
      throw new BadRequestException(`Solo hay $${esperado.toFixed(2)} en caja`);
    }

    const autorizadoPorId = await this.supervisor.aprobador(
      userId, data.pinSupervisor, 'RETIRO_CAJA', `Retirar $${Number(data.monto).toFixed(2)} de la caja necesita autorización`,
    );

    return this.prisma.$transaction(async (tx) => {
      const mov = await tx.corteMovimiento.create({
        data: { corteId: data.corteId, tipo: 'RETIRO', monto: data.monto, motivo: motivo.texto, motivoId: motivo.id, usuarioId: userId },
      });
      await this.supervisor.registrar(
        { accion: 'RETIRO_CAJA', solicitadoPorId: userId, autorizadoPorId, sucursalId: corte.sucursalId, monto: data.monto, referenciaTipo: 'CORTE_MOVIMIENTO', referenciaId: mov.id, detalle: motivo.texto ?? undefined },
        tx,
      );
      return mov;
    });
  }

  async entrada(data: { corteId: number; monto: number; motivo?: string }, userId: number) {
    const corte = await this.prisma.corteCaja.findUnique({ where: { id: data.corteId } });
    if (!corte || corte.estatus === 'CERRADO') throw new BadRequestException('Corte no encontrado o cerrado');
    if (!(data.monto > 0)) throw new BadRequestException('El monto debe ser mayor a cero');
    return this.prisma.corteMovimiento.create({
      data: { corteId: data.corteId, tipo: 'ENTRADA', monto: data.monto, motivo: data.motivo, usuarioId: userId },
    });
  }

  /** Motivo del catálogo (si viene id) con nota opcional; si no, texto libre. */
  private async resolverMotivo(tipo: string, motivoId?: number, nota?: string) {
    const extra = nota?.trim() || '';
    if (!motivoId) return { id: null as number | null, texto: extra || null };
    const m = await this.prisma.motivo.findFirst({ where: { id: motivoId, tipo, activo: true } });
    if (!m) throw new BadRequestException('Motivo no válido');
    return { id: m.id, texto: extra ? `${m.descripcion}: ${extra}` : m.descripcion };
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

    const e = await this.calcularEfectivo(corte);
    return {
      corte: { id: corte.id, abierto: corte.fechaApertura, inicial: Number(corte.montoInicial) },
      ventas: { efectivo: e.efectivo, tarjeta: e.tarjeta, transferencia: e.transferencia, total: e.efectivo + e.tarjeta + e.transferencia, operaciones: e.operaciones },
      movimientos: { retiros: e.retiros, entradas: e.entradas, balance: e.entradas - e.retiros },
      efectivoEsperado: e.esperado,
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
      select: { id: true, codigoInterno: true, descripcionCorta: true, precioMenudeo: true, precioMayoreo: true, iva: true, ventaPorPeso: true },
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

  /**
   * Devolución desde la caja. Antes: sumaba existencia en todos los almacenes del
   * producto, no usaba transacción y marcaba la venta entera como CANCELADA aunque
   * se devolviera una sola pieza. Ahora regresa la mercancía al almacén de la venta
   * (y a sus lotes), no deja devolver más de lo vendido y solo cancela la venta si
   * se devolvió todo.
   */
  async devolucionPos(dto: DevolucionPosDto, userId: number) {
    if (!dto.items?.length) throw new BadRequestException('Indica qué productos se devuelven');
    const motivo = await this.resolverMotivo('DEVOLUCION', dto.motivoId, dto.motivo);
    if (!motivo.texto) throw new BadRequestException('Indica el motivo de la devolución');
    const folio = await this.generarFolioDevolucion();

    return this.prisma.$transaction(async (tx) => {
      const venta = await tx.venta.findUnique({ where: { id: dto.ventaId }, include: { detalles: true } });
      if (!venta) throw new NotFoundException('Venta no encontrada');
      if (venta.estatus === 'CANCELADA') throw new BadRequestException('La venta está cancelada');

      const previas = await tx.devolucionDetalle.findMany({
        where: { ventaDetalle: { ventaId: venta.id }, devolucion: { estatus: { not: 'CANCELADA' } } },
        select: { ventaDetalleId: true, cantidad: true },
      });
      const devuelto = new Map<number, number>();
      for (const p of previas) devuelto.set(p.ventaDetalleId, (devuelto.get(p.ventaDetalleId) ?? 0) + Number(p.cantidad));

      let subtotal = 0;
      let iva = 0;
      const dets: any[] = [];
      // Renglones no revendibles: se dan de baja como merma ya creada la devolución (ADR-015).
      const bajas: { indice: number; regresos: Regreso[]; motivoMermaId: number }[] = [];
      for (const item of dto.items) {
        const condicion = condicionDe(item);
        // Con PEPS un producto puede venir en varias líneas (una por lote).
        const lineas = venta.detalles.filter((d) => d.productoId === item.productoId);
        if (!lineas.length) throw new BadRequestException(`El producto ${item.productoId} no está en la venta`);
        const disponible = lineas.reduce((s2, d) => s2 + Number(d.cantidad) - (devuelto.get(d.id) ?? 0), 0);
        if (item.cantidad > disponible + 0.00001) {
          throw new BadRequestException(`Solo se pueden devolver ${disponible} del producto ${item.productoId}`);
        }

        let resta = item.cantidad;
        for (const d of lineas) {
          if (resta <= 0.00001) break;
          const libre = Number(d.cantidad) - (devuelto.get(d.id) ?? 0);
          if (libre <= 0) continue;
          const cant = Math.min(resta, libre);
          resta -= cant;
          devuelto.set(d.id, (devuelto.get(d.id) ?? 0) + cant);

          const sub = cant * Number(d.precioUnitario) - Number(d.descuento) * (cant / Number(d.cantidad));
          const ivaLinea = sub * (Number(d.iva) / 100);
          subtotal += sub;
          iva += ivaLinea;
          dets.push({
            ventaDetalleId: d.id, productoId: d.productoId, cantidad: cant,
            precioUnitario: d.precioUnitario, subtotal: sub, iva: ivaLinea, total: sub + ivaLinea, condicion,
          });

          const regresos = await regresarDetalle(tx, {
            detalle: d, cantidad: cant, almacenId: almacenDeVenta(venta), userId,
            referenciaTipo: 'DEVOLUCION', referenciaId: venta.id,
            observaciones: `Devolución ${folio} de la venta ${venta.folio}`,
          });
          if (condicion === 'MERMA') bajas.push({ indice: dets.length - 1, regresos, motivoMermaId: Number(item.motivoMermaId) });
        }
      }

      const r = (n: number) => Math.round(n * 100) / 100;
      const dev = await tx.devolucion.create({
        data: {
          folio, ventaId: venta.id, usuarioId: userId, motivo: motivo.texto!, motivoId: motivo.id,
          subtotal: r(subtotal), iva: r(iva), total: r(subtotal + iva),
          detalles: { create: dets },
        },
      });
      if (bajas.length) {
        const creados = await tx.devolucionDetalle.findMany({ where: { devolucionId: dev.id }, orderBy: { id: 'asc' } });
        for (const b of bajas) {
          await darDeBajaLoDevuelto(tx, this.lotes, {
            regresos: b.regresos, almacenId: almacenDeVenta(venta), motivoMermaId: b.motivoMermaId, usuarioId: userId,
            devolucionDetalleId: creados[b.indice].id, nota: `Devolución ${folio} de la venta ${venta.folio}, no se puede revender`,
          });
        }
      }

      const todoDevuelto = venta.detalles.every((d) => (devuelto.get(d.id) ?? 0) >= Number(d.cantidad) - 0.00001);
      if (todoDevuelto) {
        await tx.venta.update({ where: { id: venta.id }, data: { estatus: 'CANCELADA', motivoCancelacion: `Devolución total: ${motivo.texto}` } });
      }

      // Igual que /devoluciones: a crédito baja la deuda y sólo el resto se le regresa (ADR-016).
      const total = c(dev.total);
      const aplicado = await aplicarDevolucionACredito(tx, venta, total);
      return tx.devolucion.update({
        where: { id: dev.id },
        data: { aplicadoCredito: p(aplicado), reembolso: p(total - aplicado) },
        include: { detalles: true },
      });
    });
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

  private generarFolio(prefijo: string): Promise<string> {
    return siguienteFolio(this.prisma.venta, prefijo);
  }
}
