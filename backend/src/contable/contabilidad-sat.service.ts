import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { POLIZA_VIVA, PolizaEngineService } from './poliza-engine.service';
import { aColumna, c, esDia, p, sumarDias } from '../common/utils/fechas';

export interface FilaBalanza {
  cuentaId: number;
  codigo: string;
  nombre: string;
  codigoSat: string | null;
  tipo: string;
  naturaleza: string;
  nivel: number;
  esDetalle: boolean;
  cuentaPadreId: number | null;
  saldoInicial: number;
  debe: number;
  haber: number;
  saldoFinal: number;
}

/** TipoSolicitud del XML de pólizas: AF y FC llevan número de orden; DE y CO, número de trámite. */
export const SOLICITUDES_POLIZAS: Record<string, string> = {
  AF: 'Acto de fiscalización',
  FC: 'Fiscalización compulsa',
  DE: 'Devolución',
  CO: 'Compensación',
};

const xml = (v: unknown) =>
  String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\r\n\t]+/g, ' ');
const dinero = (centavos: number) => (centavos / 100).toFixed(2);
const attrs = (o: Record<string, unknown>) =>
  Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${k}="${xml(v)}"`).join(' ');

/**
 * Balanza con saldos, contabilidad electrónica del SAT (XML 1.3 de catálogo, balanza
 * y pólizas) y cierre del ejercicio. ADR-013.
 */
@Injectable()
export class ContabilidadSatService {
  constructor(private prisma: PrismaService, private engine: PolizaEngineService) {}

  /**
   * Balanza de comprobación del rango: saldo inicial (saldo de apertura de la cuenta más
   * todo lo anterior), cargos, abonos y saldo final, con las cuentas de grupo acumuladas.
   * Sólo cuenta pólizas aplicadas (una anulada en un periodo cerrado sigue ahí, y su
   * reversa en el periodo en que se registró).
   */
  async balanza(desde: string, hasta: string, opciones: { sinCierre?: boolean; todas?: boolean } = {}): Promise<FilaBalanza[]> {
    if (!esDia(desde) || !esDia(hasta) || desde > hasta) throw new BadRequestException('Rango de fechas no válido');
    const cuentas = await this.prisma.cuentaContable.findMany({ orderBy: { codigo: 'asc' } });
    const filtro = (fecha: object) => ({
      poliza: {
        estatus: 'APLICADA' as const,
        fecha,
        ...(opciones.sinCierre ? { OR: [{ origenTipo: null }, { origenTipo: { not: 'CIERRE' } }] } : {}),
      },
    });
    const sumas = async (fecha: object) => {
      const filas = await this.prisma.movimientoPoliza.groupBy({ by: ['cuentaId'], where: filtro(fecha), _sum: { debe: true, haber: true } });
      return new Map(filas.map((f) => [f.cuentaId, { debe: c(f._sum.debe), haber: c(f._sum.haber) }]));
    };
    const antes = await sumas({ lt: aColumna(desde) });
    const periodo = await sumas({ gte: aColumna(desde), lt: aColumna(sumarDias(hasta, 1)) });

    // Todo en "deudor positivo" para poder acumular cuentas de naturaleza distinta.
    const crudo = new Map<number, { inicial: number; debe: number; haber: number }>();
    for (const cta of cuentas) {
      const a = antes.get(cta.id) ?? { debe: 0, haber: 0 };
      const m = periodo.get(cta.id) ?? { debe: 0, haber: 0 };
      const apertura = c(cta.saldoInicial) * (cta.naturaleza === 'DEUDORA' ? 1 : -1);
      crudo.set(cta.id, { inicial: apertura + a.debe - a.haber, debe: m.debe, haber: m.haber });
    }
    const porId = new Map(cuentas.map((x) => [x.id, x]));
    const acumulado = new Map<number, { inicial: number; debe: number; haber: number }>();
    for (const cta of cuentas) {
      const propio = crudo.get(cta.id)!;
      for (let id: number | null = cta.id, vueltas = 0; id != null && vueltas < 20; id = porId.get(id)?.cuentaPadreId ?? null, vueltas++) {
        const ac = acumulado.get(id) ?? { inicial: 0, debe: 0, haber: 0 };
        ac.inicial += propio.inicial;
        ac.debe += propio.debe;
        ac.haber += propio.haber;
        acumulado.set(id, ac);
      }
    }

    return cuentas
      .map((cta) => {
        const a = acumulado.get(cta.id)!;
        const signo = cta.naturaleza === 'DEUDORA' ? 1 : -1;
        return {
          cuentaId: cta.id,
          codigo: cta.codigo,
          nombre: cta.nombre,
          codigoSat: cta.codigoSat,
          tipo: cta.tipo,
          naturaleza: cta.naturaleza,
          nivel: cta.nivel,
          esDetalle: cta.esDetalle,
          cuentaPadreId: cta.cuentaPadreId,
          saldoInicial: signo * a.inicial,
          debe: a.debe,
          haber: a.haber,
          saldoFinal: signo * (a.inicial + a.debe - a.haber),
        };
      })
      .filter((f) => opciones.todas || f.saldoInicial !== 0 || f.debe !== 0 || f.haber !== 0)
      .map((f) => ({ ...f, saldoInicial: p(f.saldoInicial), debe: p(f.debe), haber: p(f.haber), saldoFinal: p(f.saldoFinal) }));
  }

  /** Totales de la balanza sobre las cuentas de detalle (las de grupo ya las acumulan). */
  totales(filas: FilaBalanza[]) {
    const detalle = filas.filter((f) => f.esDetalle);
    const debe = detalle.reduce((s, f) => s + c(f.debe), 0);
    const haber = detalle.reduce((s, f) => s + c(f.haber), 0);
    return { totalDebe: p(debe), totalHaber: p(haber), balanceado: debe === haber };
  }

  // ───────────── XML del SAT ─────────────

  async catalogoXml(anio: number, mes: number) {
    this.validarMes(anio, mes);
    const rfc = await this.rfcEmpresa();
    const cuentas = await this.prisma.cuentaContable.findMany({ where: { activo: true }, orderBy: { codigo: 'asc' }, include: { padre: { select: { codigo: true } } } });
    const sinCodigo = cuentas.filter((x) => !x.codigoSat);
    if (sinCodigo.length) {
      throw new BadRequestException(`Falta el código agrupador del SAT en: ${sinCodigo.slice(0, 8).map((x) => x.codigo).join(', ')}${sinCodigo.length > 8 ? '…' : ''}`);
    }
    const ns = 'http://www.sat.gob.mx/esquemas/ContabilidadE/1_3/CatalogoCuentas';
    const filas = cuentas.map((x) =>
      `  <catalogocuentas:Ctas ${attrs({ CodAgrup: x.codigoSat, NumCta: x.codigo, Desc: x.nombre.slice(0, 400), SubCtaDe: x.padre?.codigo, Nivel: x.nivel, Natur: x.naturaleza === 'DEUDORA' ? 'D' : 'A' })}/>`,
    );
    const contenido = this.documento('catalogocuentas:Catalogo', ns, `${ns} http://www.sat.gob.mx/esquemas/ContabilidadE/1_3/CatalogoCuentas/CatalogoCuentas_1_3.xsd`,
      { Version: '1.3', RFC: rfc, Mes: this.dos(mes), Anio: anio }, filas);
    return { nombre: `${rfc}${anio}${this.dos(mes)}CT.xml`, contenido };
  }

  async balanzaXml(anio: number, mes: number, tipoEnvio: 'N' | 'C' = 'N', fechaModBal?: string) {
    this.validarMes(anio, mes);
    if (tipoEnvio === 'C' && !esDia(fechaModBal)) throw new BadRequestException('La balanza complementaria lleva la fecha de la última modificación');
    const rfc = await this.rfcEmpresa();
    const { desde, hasta } = this.mesARango(anio, mes);
    const filas = (await this.balanza(desde, hasta)).map((f) =>
      `  <BCE:Ctas ${attrs({ NumCta: f.codigo, SaldoIni: dinero(c(f.saldoInicial)), Debe: dinero(c(f.debe)), Haber: dinero(c(f.haber)), SaldoFin: dinero(c(f.saldoFinal)) })}/>`,
    );
    const ns = 'http://www.sat.gob.mx/esquemas/ContabilidadE/1_3/BalanzaComprobacion';
    const contenido = this.documento('BCE:Balanza', ns, `${ns} http://www.sat.gob.mx/esquemas/ContabilidadE/1_3/BalanzaComprobacion/BalanzaComprobacion_1_3.xsd`,
      { Version: '1.3', RFC: rfc, Mes: this.dos(mes), Anio: anio, TipoEnvio: tipoEnvio, FechaModBal: tipoEnvio === 'C' ? fechaModBal : undefined }, filas);
    return { nombre: `${rfc}${anio}${this.dos(mes)}B${tipoEnvio}.xml`, contenido };
  }

  async polizasXml(anio: number, mes: number, solicitud: string, numero?: string) {
    this.validarMes(anio, mes);
    if (!SOLICITUDES_POLIZAS[solicitud]) throw new BadRequestException('Tipo de solicitud no válido (AF, FC, DE o CO)');
    const conOrden = solicitud === 'AF' || solicitud === 'FC';
    const patron = conOrden ? /^[A-Z]{3}[0-6][0-9][0-9]{5}\/[0-9]{2}$/ : /^[A-Z]{2}[0-9]{12}$/;
    if (!patron.test(numero || '')) {
      throw new BadRequestException(conOrden ? 'Falta el número de orden (formato ABC6912345/12)' : 'Falta el número de trámite (formato AB123456789012)');
    }
    const rfc = await this.rfcEmpresa();
    const { desde, hasta } = this.mesARango(anio, mes);
    const polizas = await this.polizasDelRango(desde, hasta);
    const filas: string[] = [];
    for (const pol of polizas) {
      filas.push(`  <PLZ:Poliza ${attrs({ NumUnIdenPol: pol.folio, Fecha: pol.fecha.toISOString().slice(0, 10), Concepto: pol.concepto.slice(0, 300) })}>`);
      for (const m of pol.movimientos) {
        const t = attrs({
          NumCta: m.cuenta.codigo, DesCta: m.cuenta.nombre.slice(0, 100), Concepto: (m.descripcion || pol.concepto).slice(0, 200),
          Debe: dinero(c(m.debe)), Haber: dinero(c(m.haber)),
        });
        if (m.uuidCfdi) {
          filas.push(`    <PLZ:Transaccion ${t}>`);
          filas.push(`      <PLZ:CompNal ${attrs({ UUID_CFDI: m.uuidCfdi.toUpperCase(), RFC: m.rfcCfdi || 'XAXX010101000', MontoTotal: dinero(c(m.montoCfdi ?? Math.max(Number(m.debe), Number(m.haber)))) })}/>`);
          filas.push('    </PLZ:Transaccion>');
        } else {
          filas.push(`    <PLZ:Transaccion ${t}/>`);
        }
      }
      filas.push('  </PLZ:Poliza>');
    }
    const ns = 'http://www.sat.gob.mx/esquemas/ContabilidadE/1_3/PolizasPeriodo';
    const contenido = this.documento('PLZ:Polizas', ns, `${ns} http://www.sat.gob.mx/esquemas/ContabilidadE/1_3/PolizasPeriodo/PolizasPeriodo_1_3.xsd`,
      { Version: '1.3', RFC: rfc, Mes: this.dos(mes), Anio: anio, TipoSolicitud: solicitud, [conOrden ? 'NumOrden' : 'NumTramite']: numero }, filas);
    return { nombre: `${rfc}${anio}${this.dos(mes)}PL.xml`, contenido };
  }

  /** Pólizas del rango en CSV, una fila por movimiento, para el contador. */
  async polizasCsv(desde: string, hasta: string) {
    if (!esDia(desde) || !esDia(hasta) || desde > hasta) throw new BadRequestException('Rango de fechas no válido');
    const celda = (v: unknown) => {
      const s = String(v ?? '');
      return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lineas = [['Poliza', 'Tipo', 'Fecha', 'Concepto', 'Cuenta', 'Nombre cuenta', 'Descripcion', 'Cargo', 'Abono', 'UUID'].join(',')];
    for (const pol of await this.polizasDelRango(desde, hasta)) {
      for (const m of pol.movimientos) {
        lineas.push([pol.folio, pol.tipoPoliza.nombre, pol.fecha.toISOString().slice(0, 10), pol.concepto, m.cuenta.codigo, m.cuenta.nombre,
          m.descripcion, Number(m.debe).toFixed(2), Number(m.haber).toFixed(2), m.uuidCfdi].map(celda).join(','));
      }
    }
    return { nombre: `polizas_${desde}_${hasta}.csv`, contenido: '\uFEFF' + lineas.join('\r\n') };
  }

  // ───────────── cierre ─────────────

  /**
   * Cierre del ejercicio: lleva a cero las cuentas de ingresos, costos y gastos del año
   * contra la utilidad del ejercicio, con fecha 31 de diciembre.
   */
  async cerrarEjercicio(anio: number, usuarioId: number) {
    if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) throw new BadRequestException('Año no válido');
    const ya = await this.prisma.poliza.findFirst({ where: { origenTipo: 'CIERRE', origenId: anio, ...POLIZA_VIVA } });
    if (ya) throw new BadRequestException(`El ejercicio ${anio} ya tiene su póliza de cierre (${ya.folio})`);

    const filas = (await this.balanza(`${anio}-01-01`, `${anio}-12-31`, { sinCierre: true })).filter(
      (f) => f.esDetalle && ['INGRESO', 'COSTO', 'GASTO'].includes(f.tipo),
    );
    const lineas: { cuentaId?: number; rol?: string; debe?: number; haber?: number; descripcion: string }[] = [];
    let resultado = 0;
    for (const f of filas) {
      const neto = c(f.debe) - c(f.haber);
      if (neto === 0) continue;
      lineas.push({ cuentaId: f.cuentaId, debe: neto < 0 ? p(-neto) : 0, haber: neto > 0 ? p(neto) : 0, descripcion: `Cierre ${anio}` });
      resultado -= neto;
    }
    if (!lineas.length) throw new BadRequestException(`No hay movimientos de resultados en ${anio}`);
    lineas.push({ rol: 'RESULTADO_EJERCICIO', debe: resultado < 0 ? p(-resultado) : 0, haber: resultado > 0 ? p(resultado) : 0, descripcion: `Resultado ${anio}` });

    const poliza = await this.prisma.$transaction((tx) =>
      this.engine.registrar(tx, { tipo: 'DI', fecha: `${anio}-12-31`, concepto: `Cierre del ejercicio ${anio}`, lineas, origenTipo: 'CIERRE', origenId: anio, usuarioId }),
    );
    return { poliza, utilidad: p(resultado) };
  }

  // ───────────── auxiliares ─────────────

  private polizasDelRango(desde: string, hasta: string) {
    return this.prisma.poliza.findMany({
      where: { estatus: 'APLICADA', fecha: { gte: aColumna(desde), lt: aColumna(sumarDias(hasta, 1)) } },
      orderBy: [{ fecha: 'asc' }, { folio: 'asc' }],
      include: { tipoPoliza: true, movimientos: { orderBy: { id: 'asc' }, include: { cuenta: { select: { codigo: true, nombre: true } } } } },
    });
  }

  async rfcEmpresa(): Promise<string> {
    const cfdi = await this.prisma.cfdiConfiguracion.findFirst({ where: { activo: true }, select: { rfcEmisor: true } });
    const general = await this.prisma.configuracionGeneral.findFirst({ select: { empresaRfc: true } });
    const rfc = (cfdi?.rfcEmisor || general?.empresaRfc || '').trim().toUpperCase();
    if (!/^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$/.test(rfc)) {
      throw new BadRequestException('Captura un RFC válido de la empresa en Configuración (o en la configuración del CFDI)');
    }
    return rfc;
  }

  private documento(raiz: string, ns: string, ubicacion: string, cabecera: Record<string, unknown>, filas: string[]) {
    const prefijo = raiz.split(':')[0];
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      `<${raiz} xmlns:${prefijo}="${ns}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="${ubicacion}" ${attrs(cabecera)}>`,
      ...filas,
      `</${raiz}>`,
      '',
    ].join('\n');
  }

  private validarMes(anio: number, mes: number) {
    if (!Number.isInteger(anio) || anio < 2000 || anio > 2100 || !Number.isInteger(mes) || mes < 1 || mes > 12) {
      throw new BadRequestException('Mes o año no válido');
    }
  }

  mesARango(anio: number, mes: number) {
    const desde = `${anio}-${this.dos(mes)}-01`;
    const fin = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
    return { desde, hasta: `${anio}-${this.dos(mes)}-${this.dos(fin)}` };
  }

  private dos(n: number) {
    return String(n).padStart(2, '0');
  }
}
