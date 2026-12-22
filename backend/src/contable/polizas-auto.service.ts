import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { LineaPoliza, NuevaPoliza, POLIZA_VIVA, PolizaEngineService } from './poliza-engine.service';
import { aColumna, c, diaDeColumna, diaDeNegocio, diasEntre, esDia, holgura, p } from '../common/utils/fechas';

/** RFC genérico de público en general para el nodo CompNal cuando el cliente no tiene RFC. */
const RFC_PUBLICO = 'XAXX010101000';

export const ORIGENES = ['VENTA', 'ABONO_CXC', 'COSTO_DIA', 'RECEPCION', 'FACTURA_PROV', 'PAGO_CXP', 'DEVOLUCION', 'NOMINA', 'MOV_BANCO'] as const;
type Origen = (typeof ORIGENES)[number];

interface Pendiente {
  origenTipo: Origen;
  origenId: number;
  /** Lo que identifica al documento en los errores. */
  folio: string;
  poliza: Omit<NuevaPoliza, 'usuarioId' | 'origenTipo' | 'origenId'>;
}

export interface ResultadoGeneracion {
  creadas: Record<string, number>;
  anuladas: number;
  errores: { origen: string; folio: string; error: string }[];
}

/**
 * Pólizas automáticas (ADR-013), una por documento, con las mismas reglas del CRM:
 * - Venta: caja / bancos / clientes contra ventas 16 % y 0 % e IVA. El IVA de lo vendido
 *   a crédito va a "no cobrado" y pasa a "cobrado" con cada abono.
 * - Costo de venta y merma: una póliza por día con el costo PEPS de lo vendido y lo mermado.
 * - Compra (recepción): inventario e IVA pendiente contra proveedores; el pago a proveedor
 *   pasa el IVA a "acreditable pagado".
 * - Devolución, nómina y movimientos de banco capturados a mano.
 * Lo que no es efectivo va a bancos: a la cuenta del banco donde se registró, o a la de
 * BANCOS si todavía no se registra en ninguno.
 */
@Injectable()
export class PolizasAutoService {
  constructor(private prisma: PrismaService, private engine: PolizaEngineService) {}

  async generar(desde: string, hasta: string, usuarioId: number): Promise<ResultadoGeneracion> {
    if (!esDia(desde) || !esDia(hasta) || desde > hasta) throw new BadRequestException('Rango de fechas no válido');
    if (diasEntre(desde, hasta).length > 366) throw new BadRequestException('Genera a lo más un año a la vez');

    const roles = await this.engine.roles();
    const resultado: ResultadoGeneracion = { creadas: Object.fromEntries(ORIGENES.map((o) => [o, 0])), anuladas: 0, errores: [] };
    const bancos = await this.cuentasDeBanco();

    // Primero se anulan las de documentos cancelados: el costo del día se recalcula sin ellos.
    resultado.anuladas += await this.anularHuerfanas(usuarioId, resultado);

    const pendientes: Pendiente[] = [
      ...(await this.ventas(desde, hasta, bancos)),
      ...(await this.abonos(desde, hasta, bancos)),
      ...(await this.recepciones(desde, hasta)),
      ...(await this.facturasSinRecepcion(desde, hasta)),
      ...(await this.pagosProveedor(desde, hasta, bancos)),
      ...(await this.devoluciones(desde, hasta)),
      ...(await this.nominas(desde, hasta, bancos)),
      ...(await this.movimientosBanco(desde, hasta)),
    ];

    const vivas = await this.vivas(pendientes);
    for (const pend of pendientes) {
      if (vivas.has(`${pend.origenTipo}:${pend.origenId}`)) continue;
      await this.intentar(resultado, pend.origenTipo, pend.folio, async () => {
        const creada = await this.prisma.$transaction((tx) =>
          this.engine.registrar(tx, { ...pend.poliza, origenTipo: pend.origenTipo, origenId: pend.origenId, usuarioId }, roles),
        );
        if (creada) resultado.creadas[pend.origenTipo]++;
      });
    }

    await this.costoPorDia(desde, hasta, usuarioId, roles, resultado);
    return resultado;
  }

  // ───────────── documentos ─────────────

  private async ventas(desde: string, hasta: string, bancos: Map<string, number | null>): Promise<Pendiente[]> {
    const ventas = await this.prisma.venta.findMany({
      where: { createdAt: holgura(desde, hasta), estatus: { not: 'CANCELADA' } },
      include: {
        detalles: { select: { subtotal: true, descuento: true, iva: true } },
        pagos: true,
        cuentasCobrar: { select: { montoOriginal: true } },
        cliente: { select: { rfc: true, razonSocial: true, nombreComercial: true } },
        cfdiComplemento: { where: { estatus: 'TIMBRADO' }, select: { uuid: true }, take: 1 },
      },
    });
    return ventas
      .filter((v) => this.enRango(diaDeNegocio(v.createdAt), desde, hasta))
      .filter((v) => c(v.total) > 0)
      .map((v) => {
        const total = c(v.total);
        const iva = c(v.iva);
        const credito = Math.min(total, v.cuentasCobrar.reduce((s, x) => s + c(x.montoOriginal), 0));
        const debitos: LineaPoliza[] = [];
        let noEfectivo = 0;
        for (const pago of v.pagos) {
          if (pago.metodoPago === 'EFECTIVO') continue;
          const monto = Math.min(c(pago.monto), total - credito - noEfectivo);
          if (monto <= 0) continue;
          noEfectivo += monto;
          debitos.push({ ...this.dinero(pago.metodoPago, bancos.get(`VENTA_PAGO:${pago.id}`)), debe: p(monto), descripcion: pago.referencia });
        }
        const efectivo = total - credito - noEfectivo;
        if (efectivo > 0) debitos.unshift({ rol: 'CAJA', debe: p(efectivo) });
        if (credito > 0) debitos.push({ rol: 'CLIENTES', debe: p(credito), descripcion: this.nombreCliente(v.cliente) });

        const uuid = v.cfdiComplemento[0]?.uuid;
        if (uuid) Object.assign(debitos[0], { uuid, rfc: v.cliente?.rfc || RFC_PUBLICO, montoCfdi: p(total) });

        const ivaPorCobrar = total > 0 ? Math.round((iva * credito) / total) : 0;
        return {
          origenTipo: 'VENTA' as const,
          origenId: v.id,
          folio: v.folio,
          poliza: {
            tipo: credito > 0 ? 'DI' : 'IN',
            fecha: diaDeNegocio(v.createdAt),
            concepto: `Venta ${v.folio}`,
            sucursalId: v.sucursalId,
            lineas: [
              ...debitos,
              ...this.ventasPorTasa(total - iva, v.detalles),
              { rol: 'IVA_TRASLADADO_NO_COBRADO', haber: p(ivaPorCobrar) },
              { rol: 'IVA_TRASLADADO_COBRADO', haber: p(iva - ivaPorCobrar) },
            ],
          },
        };
      });
  }

  private async abonos(desde: string, hasta: string, bancos: Map<string, number | null>): Promise<Pendiente[]> {
    const abonos = await this.prisma.cuentaCobrarAbono.findMany({
      where: { fechaAbono: { gte: aColumna(desde), lte: aColumna(hasta) } },
      include: { cuenta: { include: { venta: { select: { folio: true, iva: true, total: true, sucursalId: true } }, cliente: { select: { razonSocial: true, nombreComercial: true } } } } },
    });
    return abonos.map((a) => {
      const monto = c(a.monto);
      const venta = a.cuenta.venta;
      const iva = c(venta.total) > 0 ? Math.round((monto * c(venta.iva)) / c(venta.total)) : 0;
      return {
        origenTipo: 'ABONO_CXC' as const,
        origenId: a.id,
        folio: `Abono ${a.id} de ${venta.folio}`,
        poliza: {
          tipo: 'IN' as const,
          fecha: diaDeColumna(a.fechaAbono),
          concepto: `Cobro de ${venta.folio} · ${this.nombreCliente(a.cuenta.cliente)}`,
          sucursalId: venta.sucursalId,
          lineas: [
            { ...this.dinero(a.metodoPago, bancos.get(`ABONO_CXC:${a.id}`)), debe: p(monto), descripcion: a.referencia },
            { rol: 'CLIENTES', haber: p(monto) },
            { rol: 'IVA_TRASLADADO_NO_COBRADO', debe: p(iva) },
            { rol: 'IVA_TRASLADADO_COBRADO', haber: p(iva) },
          ],
        },
      };
    });
  }

  private async recepciones(desde: string, hasta: string): Promise<Pendiente[]> {
    const recepciones = await this.prisma.recepcionCompra.findMany({
      where: { fechaRecepcion: holgura(desde, hasta) },
      include: {
        proveedor: { select: { rfc: true, razonSocial: true } },
        facturas: { select: { uuidCfdi: true, total: true }, take: 1 },
        ordenCompra: { select: { sucursalId: true } },
      },
    });
    return recepciones
      .filter((r) => this.enRango(diaDeNegocio(r.fechaRecepcion), desde, hasta) && c(r.total) > 0)
      .map((r) => {
        const factura = r.facturas[0];
        return {
          origenTipo: 'RECEPCION' as const,
          origenId: r.id,
          folio: r.folio,
          poliza: {
            tipo: 'DI' as const,
            fecha: diaDeNegocio(r.fechaRecepcion),
            concepto: `Compra ${r.folio} · ${r.proveedor.razonSocial}`,
            sucursalId: r.ordenCompra?.sucursalId ?? null,
            lineas: [
              { rol: 'INVENTARIO', debe: p(c(r.subtotal)), descripcion: r.facturaProveedor },
              { rol: 'IVA_ACREDITABLE_PENDIENTE', debe: p(c(r.iva)) },
              {
                rol: 'PROVEEDORES', haber: p(c(r.total)), descripcion: r.proveedor.razonSocial,
                uuid: factura?.uuidCfdi, rfc: r.proveedor.rfc, montoCfdi: factura ? Number(factura.total) : null,
              },
            ],
          },
        };
      });
  }

  /** Facturas de proveedor capturadas sin recepción (con recepción, su póliza es la de la compra). */
  private async facturasSinRecepcion(desde: string, hasta: string): Promise<Pendiente[]> {
    const facturas = await this.prisma.facturaProveedor.findMany({
      where: { recepcionId: null, fechaFactura: { gte: aColumna(desde), lte: aColumna(hasta) }, estatus: { not: 'CANCELADA' } },
      include: { proveedor: { select: { rfc: true, razonSocial: true } } },
    });
    return facturas.filter((f) => c(f.total) > 0).map((f) => ({
      origenTipo: 'FACTURA_PROV' as const,
      origenId: f.id,
      folio: `Factura ${f.folio}`,
      poliza: {
        tipo: 'DI' as const,
        fecha: diaDeColumna(f.fechaFactura),
        concepto: `Factura de proveedor ${f.folio} · ${f.proveedor.razonSocial}`,
        lineas: [
          { rol: 'INVENTARIO', debe: p(c(f.subtotal)) },
          { rol: 'IVA_ACREDITABLE_PENDIENTE', debe: p(c(f.iva)) },
          { rol: 'PROVEEDORES', haber: p(c(f.total)), descripcion: f.proveedor.razonSocial, uuid: f.uuidCfdi, rfc: f.proveedor.rfc, montoCfdi: Number(f.total) },
        ],
      },
    }));
  }

  private async pagosProveedor(desde: string, hasta: string, bancos: Map<string, number | null>): Promise<Pendiente[]> {
    const pagos = await this.prisma.cuentaPagarPago.findMany({
      where: { fechaPago: { gte: aColumna(desde), lte: aColumna(hasta) } },
      include: { cuenta: { include: { facturaProveedor: { select: { folio: true, iva: true, total: true, uuidCfdi: true } }, proveedor: { select: { rfc: true, razonSocial: true } } } } },
    });
    return pagos.map((pg) => {
      const monto = c(pg.monto);
      const fact = pg.cuenta.facturaProveedor;
      const iva = c(fact.total) > 0 ? Math.round((monto * c(fact.iva)) / c(fact.total)) : 0;
      return {
        origenTipo: 'PAGO_CXP' as const,
        origenId: pg.id,
        folio: `Pago ${pg.id} de la factura ${fact.folio}`,
        poliza: {
          tipo: 'EG' as const,
          fecha: diaDeColumna(pg.fechaPago),
          concepto: `Pago a ${pg.cuenta.proveedor.razonSocial}, factura ${fact.folio}`,
          sucursalId: pg.cuenta.sucursalId,
          lineas: [
            { rol: 'PROVEEDORES', debe: p(monto), descripcion: pg.cuenta.proveedor.razonSocial, uuid: fact.uuidCfdi, rfc: pg.cuenta.proveedor.rfc, montoCfdi: Number(fact.total) },
            { ...this.dinero(pg.metodoPago, bancos.get(`PAGO_CXP:${pg.id}`)), haber: p(monto), descripcion: pg.referencia },
            { rol: 'IVA_ACREDITABLE_PAGADO', debe: p(iva) },
            { rol: 'IVA_ACREDITABLE_PENDIENTE', haber: p(iva) },
          ],
        },
      };
    });
  }

  private async devoluciones(desde: string, hasta: string): Promise<Pendiente[]> {
    const devs = await this.prisma.devolucion.findMany({
      where: { fechaDevolucion: { gte: aColumna(desde), lte: aColumna(hasta) }, estatus: 'COMPLETADA' },
      include: {
        venta: { select: { folio: true, tipoVenta: true, sucursalId: true } },
        detalles: { select: { cantidad: true, ventaDetalle: { select: { costoUnitario: true } } } },
      },
    });
    return devs.filter((d) => c(d.total) > 0).map((d) => {
      const total = c(d.total);
      const iva = c(d.iva);
      let credito = c(d.aplicadoCredito);
      let reembolso = c(d.reembolso);
      // Devoluciones de antes de que se guardara cómo se pagaron.
      if (credito + reembolso === 0) {
        if (d.venta.tipoVenta === 'CREDITO') credito = total; else reembolso = total;
      }
      const ivaCredito = Math.round((iva * credito) / total);
      const costo = d.detalles.reduce((s, x) => s + Math.round(Number(x.cantidad) * c(x.ventaDetalle.costoUnitario)), 0);
      return {
        origenTipo: 'DEVOLUCION' as const,
        origenId: d.id,
        folio: d.folio,
        poliza: {
          tipo: reembolso > 0 ? ('EG' as const) : ('DI' as const),
          fecha: diaDeColumna(d.fechaDevolucion),
          concepto: `Devolución ${d.folio} de la venta ${d.venta.folio}`,
          sucursalId: d.venta.sucursalId,
          lineas: [
            { rol: 'DEVOLUCIONES', debe: p(total - iva) },
            { rol: 'IVA_TRASLADADO_NO_COBRADO', debe: p(ivaCredito) },
            { rol: 'IVA_TRASLADADO_COBRADO', debe: p(iva - ivaCredito) },
            { rol: 'CLIENTES', haber: p(credito) },
            { rol: 'CAJA', haber: p(reembolso) },
            { rol: 'INVENTARIO', debe: p(costo), descripcion: 'Mercancía devuelta al almacén' },
            { rol: 'COSTO_VENTA', haber: p(costo) },
          ],
        },
      };
    });
  }

  private async nominas(desde: string, hasta: string, bancos: Map<string, number | null>): Promise<Pendiente[]> {
    const nominas = await this.prisma.nomina.findMany({
      where: { estatus: 'PAGADA', fechaPago: { gte: aColumna(desde), lte: aColumna(hasta) } },
      include: { lineas: true },
    });
    const cuentasBanco = await this.prisma.cuentaBancaria.findMany({ select: { id: true, cuentaContableId: true } });
    const contableDeBanco = new Map(cuentasBanco.map((b) => [b.id, b.cuentaContableId]));
    return nominas.map((n) => {
      const suma = (f: (l: (typeof n.lineas)[number]) => number) => n.lineas.reduce((s, l) => s + f(l), 0);
      const isr = suma((l) => c(l.isr) - c(l.subsidio));
      const imss = suma((l) => c(l.imss));
      const otras = suma((l) => c(l.otrasDeducciones));
      const patronal = c(n.costoPatronal);
      // Pagada con cuenta de banco elegida: esa; si no, la del movimiento que la registró.
      const banco = n.cuentaBancariaId ? contableDeBanco.get(n.cuentaBancariaId) ?? null : bancos.get(`NOMINA:${n.id}`);
      return {
        origenTipo: 'NOMINA' as const,
        origenId: n.id,
        folio: n.folio,
        poliza: {
          tipo: 'EG' as const,
          fecha: diaDeColumna(n.fechaPago!),
          concepto: `Nómina ${n.folio} del ${diaDeColumna(n.fechaInicio)} al ${diaDeColumna(n.fechaFin)}`,
          sucursalId: n.sucursalId,
          lineas: [
            { rol: 'SUELDOS', debe: p(c(n.percepciones)) },
            { rol: 'CUOTAS_PATRONALES', debe: p(patronal) },
            { ...this.dinero(n.metodoPago || 'EFECTIVO', banco), haber: p(c(n.neto)), descripcion: 'Neto pagado' },
            { rol: 'ISR_RETENIDO', haber: p(isr) },
            { rol: 'IMSS_POR_PAGAR', haber: p(imss + patronal) },
            { rol: 'ACREEDORES', haber: p(otras), descripcion: 'Otras deducciones' },
          ],
        },
      };
    });
  }

  /** Movimientos capturados a mano (comisiones, intereses): contra la cuenta que se eligió. */
  private async movimientosBanco(desde: string, hasta: string): Promise<Pendiente[]> {
    const movs = await this.prisma.movimientoBancario.findMany({
      where: { estatus: 'ACTIVO', cuentaContableId: { not: null }, origenes: { none: {} }, fecha: { gte: aColumna(desde), lte: aColumna(hasta) } },
      include: { cuentaBancaria: { select: { nombre: true, cuentaContableId: true, sucursalId: true } } },
    });
    return movs.map((m) => {
      const banco: LineaPoliza = m.cuentaBancaria.cuentaContableId ? { cuentaId: m.cuentaBancaria.cuentaContableId } : { rol: 'BANCOS' };
      const deposito = m.tipo === 'DEPOSITO';
      const monto = p(c(m.monto));
      return {
        origenTipo: 'MOV_BANCO' as const,
        origenId: m.id,
        folio: `Movimiento ${m.id} de ${m.cuentaBancaria.nombre}`,
        poliza: {
          tipo: deposito ? ('IN' as const) : ('EG' as const),
          fecha: diaDeColumna(m.fecha),
          concepto: `${m.cuentaBancaria.nombre}: ${m.descripcion}`,
          sucursalId: m.cuentaBancaria.sucursalId,
          lineas: deposito
            ? [{ ...banco, debe: monto, descripcion: m.referencia }, { cuentaId: m.cuentaContableId!, haber: monto }]
            : [{ cuentaId: m.cuentaContableId!, debe: monto }, { ...banco, haber: monto, descripcion: m.referencia }],
        },
      };
    });
  }

  /**
   * Costo de venta y merma, una póliza por día. Si el día cambió (se canceló una venta o
   * una merma después), se anula la póliza y se registra otra con el monto nuevo.
   */
  private async costoPorDia(desde: string, hasta: string, usuarioId: number, roles: Record<string, number>, r: ResultadoGeneracion) {
    const costo = new Map<string, number>();
    const merma = new Map<string, number>();
    const ventas = await this.prisma.venta.findMany({
      where: { createdAt: holgura(desde, hasta), estatus: { not: 'CANCELADA' } },
      select: { createdAt: true, detalles: { select: { cantidad: true, costoUnitario: true } } },
    });
    for (const v of ventas) {
      const dia = diaDeNegocio(v.createdAt);
      const suma = v.detalles.reduce((s, d) => s + Math.round(Number(d.cantidad) * c(d.costoUnitario)), 0);
      costo.set(dia, (costo.get(dia) ?? 0) + suma);
    }
    const mermas = await this.prisma.merma.findMany({ where: { fecha: holgura(desde, hasta), estatus: 'ACTIVA' }, select: { fecha: true, costoTotal: true } });
    for (const m of mermas) {
      const dia = diaDeNegocio(m.fecha);
      merma.set(dia, (merma.get(dia) ?? 0) + c(m.costoTotal));
    }

    const ids = diasEntre(desde, hasta).map((d) => Number(d.replace(/-/g, '')));
    const vivas = await this.prisma.poliza.findMany({ where: { origenTipo: 'COSTO_DIA', origenId: { in: ids }, ...POLIZA_VIVA }, select: { id: true, origenId: true, totalDebe: true } });
    const viva = new Map(vivas.map((v) => [v.origenId!, v]));

    for (const dia of diasEntre(desde, hasta)) {
      const id = Number(dia.replace(/-/g, ''));
      const cv = costo.get(dia) ?? 0;
      const mm = merma.get(dia) ?? 0;
      const actual = viva.get(id);
      if (actual && c(actual.totalDebe) === cv + mm) continue;
      if (!actual && cv + mm <= 0) continue;
      await this.intentar(r, 'COSTO_DIA', `Costo del ${dia}`, async () => {
        await this.prisma.$transaction(async (tx) => {
          if (actual) {
            await this.engine.anular(tx, actual.id, usuarioId, 'el costo del día cambió');
            r.anuladas++;
          }
          if (cv + mm > 0) {
            await this.engine.registrar(tx, {
              tipo: 'DI', fecha: dia, concepto: `Costo de venta y merma del ${dia}`, origenTipo: 'COSTO_DIA', origenId: id, usuarioId,
              lineas: [
                { rol: 'COSTO_VENTA', debe: p(cv) },
                { rol: 'MERMA', debe: p(mm) },
                { rol: 'INVENTARIO', haber: p(cv + mm) },
              ],
            }, roles);
            r.creadas.COSTO_DIA++;
          }
        });
      });
    }
  }

  /** Pólizas vivas de documentos que se cancelaron después de contabilizarlos. */
  private async anularHuerfanas(usuarioId: number, r: ResultadoGeneracion) {
    const vivas = await this.prisma.poliza.findMany({
      where: { origenTipo: { in: ['VENTA', 'MOV_BANCO', 'NOMINA', 'DEVOLUCION', 'FACTURA_PROV'] }, ...POLIZA_VIVA },
      select: { id: true, folio: true, origenTipo: true, origenId: true },
    });
    const ids = (tipo: string) => vivas.filter((v) => v.origenTipo === tipo).map((v) => v.origenId!);
    const canceladas = new Set<string>([
      ...(await this.prisma.venta.findMany({ where: { id: { in: ids('VENTA') }, estatus: 'CANCELADA' }, select: { id: true } })).map((x) => `VENTA:${x.id}`),
      ...(await this.prisma.movimientoBancario.findMany({ where: { id: { in: ids('MOV_BANCO') }, estatus: 'CANCELADO' }, select: { id: true } })).map((x) => `MOV_BANCO:${x.id}`),
      ...(await this.prisma.nomina.findMany({ where: { id: { in: ids('NOMINA') }, estatus: 'CANCELADA' }, select: { id: true } })).map((x) => `NOMINA:${x.id}`),
      ...(await this.prisma.devolucion.findMany({ where: { id: { in: ids('DEVOLUCION') }, estatus: { not: 'COMPLETADA' } }, select: { id: true } })).map((x) => `DEVOLUCION:${x.id}`),
      ...(await this.prisma.facturaProveedor.findMany({ where: { id: { in: ids('FACTURA_PROV') }, estatus: 'CANCELADA' }, select: { id: true } })).map((x) => `FACTURA_PROV:${x.id}`),
    ]);
    let n = 0;
    for (const v of vivas.filter((x) => canceladas.has(`${x.origenTipo}:${x.origenId}`))) {
      await this.intentar(r, v.origenTipo!, v.folio, async () => {
        await this.prisma.$transaction((tx) => this.engine.anular(tx, v.id, usuarioId, 'el documento se canceló'));
        n++;
      });
    }
    return n;
  }

  // ───────────── auxiliares ─────────────

  private async intentar(r: ResultadoGeneracion, origen: string, folio: string, fn: () => Promise<void>) {
    try {
      await fn();
    } catch (e: any) {
      r.errores.push({ origen, folio, error: e?.response?.message || e?.message || String(e) });
    }
  }

  private async vivas(pendientes: Pendiente[]) {
    const out = new Set<string>();
    const porTipo = new Map<string, number[]>();
    for (const x of pendientes) porTipo.set(x.origenTipo, [...(porTipo.get(x.origenTipo) ?? []), x.origenId]);
    for (const [tipo, ids] of porTipo) {
      const filas = await this.prisma.poliza.findMany({ where: { origenTipo: tipo, origenId: { in: ids }, ...POLIZA_VIVA }, select: { origenId: true } });
      for (const f of filas) out.add(`${tipo}:${f.origenId}`);
    }
    return out;
  }

  /** Documento → cuenta contable del banco donde se registró (null = la de BANCOS). */
  private async cuentasDeBanco() {
    const filas = await this.prisma.movimientoBancarioOrigen.findMany({
      where: { movimiento: { estatus: 'ACTIVO' } },
      select: { origenTipo: true, origenId: true, movimiento: { select: { cuentaBancaria: { select: { cuentaContableId: true } } } } },
    });
    return new Map(filas.map((f) => [`${f.origenTipo}:${f.origenId}`, f.movimiento.cuentaBancaria.cuentaContableId]));
  }

  private dinero(metodo: string, cuentaBanco: number | null | undefined): LineaPoliza {
    if (metodo === 'EFECTIVO') return { rol: 'CAJA' };
    return cuentaBanco ? { cuentaId: cuentaBanco } : { rol: 'BANCOS' };
  }

  /** Neto de la venta repartido entre 16 % y 0 % en la proporción de sus líneas. */
  private ventasPorTasa(neto: number, detalles: { subtotal: unknown; descuento: unknown; iva: unknown }[]): LineaPoliza[] {
    let gravado = 0;
    let cero = 0;
    for (const d of detalles) {
      const base = c(d.subtotal) - c(d.descuento);
      if (Number(d.iva) > 0) gravado += base; else cero += base;
    }
    const al16 = gravado + cero > 0 ? Math.round((neto * gravado) / (gravado + cero)) : neto;
    return [{ rol: 'VENTAS_16', haber: p(al16) }, { rol: 'VENTAS_0', haber: p(neto - al16) }];
  }

  private nombreCliente(cl: { razonSocial: string | null; nombreComercial: string | null } | null) {
    return cl?.nombreComercial || cl?.razonSocial || 'Público en general';
  }

  private enRango(dia: string, desde: string, hasta: string) {
    return dia >= desde && dia <= hasta;
  }
}

