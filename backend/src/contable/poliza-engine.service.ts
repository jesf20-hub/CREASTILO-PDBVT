import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { aColumna, c, hoy, p } from '../common/utils/fechas';

type Tx = Prisma.TransactionClient;

/** DI, IN, EG (o cualquier otro tipo dado de alta, en pólizas manuales). */
export type TipoPolizaCodigo = string;

/** Una línea: la cuenta va por papel (rol) o por id. Montos en pesos. */
export interface LineaPoliza {
  rol?: string;
  cuentaId?: number;
  debe?: number;
  haber?: number;
  descripcion?: string | null;
  uuid?: string | null;
  rfc?: string | null;
  montoCfdi?: number | null;
}

export interface NuevaPoliza {
  tipo: TipoPolizaCodigo;
  /** AAAA-MM-DD */
  fecha: string;
  concepto: string;
  lineas: LineaPoliza[];
  origenTipo?: string | null;
  origenId?: number | null;
  usuarioId: number;
  sucursalId?: number | null;
}

/** Póliza viva de un documento: aplicada y sin anular. */
export const POLIZA_VIVA = { estatus: 'APLICADA' as const, anuladaAt: null };

const MESES = ['', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/**
 * Registra pólizas balanceadas (ADR-013). Una póliza automática se registra una sola vez
 * por documento (origenTipo + origenId). Un periodo cerrado no se toca: anular una póliza
 * suya registra la reversa en el periodo abierto.
 */
@Injectable()
export class PolizaEngineService {
  constructor(private prisma: PrismaService) {}

  /** Papel → id de cuenta. */
  async roles(db: Tx | PrismaService = this.prisma): Promise<Record<string, number>> {
    const filas = await db.cuentaRol.findMany();
    return Object.fromEntries(filas.map((r) => [r.rol, r.cuentaId]));
  }

  /** Devuelve null si el documento ya tiene su póliza viva. */
  async registrar(tx: Tx, nueva: NuevaPoliza, roles?: Record<string, number>) {
    // Un solo registrador a la vez: el folio y la póliza única por documento no compiten.
    await tx.$executeRawUnsafe('SELECT pg_advisory_xact_lock(4801)');

    if (nueva.origenTipo && nueva.origenId != null) {
      const viva = await tx.poliza.findFirst({
        where: { origenTipo: nueva.origenTipo, origenId: nueva.origenId, ...POLIZA_VIVA },
        select: { id: true },
      });
      if (viva) return null;
    }

    const mapa = roles ?? (await this.roles(tx));
    const lineas = nueva.lineas
      .map((l) => {
        let debe = c(l.debe);
        let haber = c(l.haber);
        // Un monto negativo es el lado contrario.
        if (debe < 0) { haber -= debe; debe = 0; }
        if (haber < 0) { debe -= haber; haber = 0; }
        const neto = Math.min(debe, haber);
        return { ...l, debe: debe - neto, haber: haber - neto };
      })
      .filter((l) => l.debe !== 0 || l.haber !== 0);
    const debe = lineas.reduce((s, l) => s + l.debe, 0);
    const haber = lineas.reduce((s, l) => s + l.haber, 0);
    if (lineas.length < 2 || debe !== haber) {
      throw new BadRequestException(`La póliza "${nueva.concepto}" no cuadra: cargos $${p(debe).toFixed(2)}, abonos $${p(haber).toFixed(2)}`);
    }

    const cuentaDe = (l: LineaPoliza): number => {
      if (l.cuentaId) return l.cuentaId;
      const id = l.rol ? mapa[l.rol] : undefined;
      if (!id) throw new BadRequestException(`Falta asignar la cuenta de ${l.rol} en Contabilidad → Cuentas automáticas`);
      return id;
    };

    const periodo = await this.periodoAbierto(tx, nueva.fecha);
    const tipo = await tx.tipoPoliza.findUnique({ where: { codigo: nueva.tipo } });
    if (!tipo) throw new BadRequestException(`No existe el tipo de póliza ${nueva.tipo}`);
    const folio = await this.siguienteFolio(tx, tipo.prefijo, nueva.fecha);

    return tx.poliza.create({
      data: {
        folio,
        fecha: aColumna(nueva.fecha),
        concepto: nueva.concepto.slice(0, 500),
        tipoPolizaId: tipo.id,
        periodoId: periodo.id,
        usuarioId: nueva.usuarioId,
        sucursalId: nueva.sucursalId ?? null,
        estatus: 'APLICADA',
        totalDebe: p(debe),
        totalHaber: p(haber),
        origenTipo: nueva.origenTipo ?? null,
        origenId: nueva.origenId ?? null,
        movimientos: {
          create: lineas.map((l) => ({
            cuentaId: cuentaDe(l),
            descripcion: l.descripcion?.slice(0, 300) || null,
            debe: p(l.debe),
            haber: p(l.haber),
            uuidCfdi: l.uuid || null,
            rfcCfdi: l.uuid ? (l.rfc || null) : null,
            montoCfdi: l.uuid && l.montoCfdi != null ? l.montoCfdi : null,
          })),
        },
      },
      include: { movimientos: true },
    });
  }

  /**
   * Anula una póliza. En un periodo abierto queda CANCELADA; en uno cerrado sigue
   * aplicada allí y se registra su reversa con fecha de hoy.
   */
  async anular(tx: Tx, polizaId: number, usuarioId: number, motivo?: string) {
    const poliza = await tx.poliza.findUnique({ where: { id: polizaId }, include: { periodo: true, tipoPoliza: true, movimientos: true } });
    if (!poliza) throw new NotFoundException('Póliza no encontrada');
    if (poliza.estatus !== 'APLICADA' || poliza.anuladaAt) throw new BadRequestException(`La póliza ${poliza.folio} ya está anulada`);

    if (poliza.periodo.estatus !== 'CERRADO') {
      return tx.poliza.update({ where: { id: polizaId }, data: { estatus: 'CANCELADA', anuladaAt: new Date() } });
    }
    const reversa = await this.registrar(tx, {
      tipo: poliza.tipoPoliza.codigo,
      fecha: hoy(),
      concepto: `Reversa de ${poliza.folio}${motivo ? ` (${motivo})` : ''}: ${poliza.concepto}`,
      lineas: poliza.movimientos.map((m) => ({ cuentaId: m.cuentaId, debe: Number(m.haber), haber: Number(m.debe), descripcion: m.descripcion })),
      origenTipo: 'REVERSA',
      origenId: poliza.id,
      usuarioId,
      sucursalId: poliza.sucursalId,
    });
    await tx.poliza.update({ where: { id: polizaId }, data: { anuladaAt: new Date() } });
    return reversa;
  }

  private async periodoAbierto(tx: Tx, fecha: string) {
    const [anio, mes] = fecha.split('-').map(Number);
    let periodo = await tx.periodoContable.findUnique({ where: { ejercicio_mes: { ejercicio: anio, mes } } });
    if (!periodo) {
      const fin = new Date(Date.UTC(anio, mes, 0));
      periodo = await tx.periodoContable.create({
        data: {
          ejercicio: anio,
          mes,
          nombre: `${MESES[mes]} ${anio}`,
          fechaInicio: new Date(Date.UTC(anio, mes - 1, 1)),
          fechaFin: fin,
        },
      });
    }
    if (periodo.estatus === 'CERRADO') {
      throw new BadRequestException(`El periodo ${String(mes).padStart(2, '0')}/${anio} está cerrado: no se le pueden agregar pólizas`);
    }
    return periodo;
  }

  /** PREFIJO-AAAAMM-00001, consecutivo por tipo y mes. */
  private async siguienteFolio(tx: Tx, prefijo: string, fecha: string) {
    const base = `${prefijo}-${fecha.slice(0, 4)}${fecha.slice(5, 7)}-`;
    const ultima = await tx.poliza.findFirst({ where: { folio: { startsWith: base } }, orderBy: { folio: 'desc' }, select: { folio: true } });
    const n = ultima ? parseInt(ultima.folio.slice(base.length), 10) + 1 : 1;
    return base + String(n).padStart(5, '0');
  }
}
