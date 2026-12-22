import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { aColumna, c, diaDeColumna, diaDeNegocio, esDia, holgura, hoy, p, sumarDias } from '../common/utils/fechas';
import {
  CuentaBancariaDto, ImportarEstadoDto, MovimientoDesdeLineaDto, MovimientoManualDto, OrigenDto, RegistrarPendientesDto,
} from './bancos.dto';

type Tx = Prisma.TransactionClient;
type Tenant = number | null | undefined;

export interface PendienteBanco {
  origenTipo: OrigenDto['origenTipo'];
  origenId: number;
  tipo: 'DEPOSITO' | 'RETIRO';
  fecha: string;
  monto: number;
  metodo: string;
  descripcion: string;
  referencia: string | null;
  sucursalId: number | null;
}

/**
 * Bancos (ADR-013), como en el CRM: el libro de cada cuenta son sus movimientos. Lo que no
 * es efectivo (tarjeta, transferencia) de ventas, cobros, pagos a proveedor y nóminas
 * espera en "por registrar" hasta que se lleva a una cuenta. El estado de cuenta se
 * importa en CSV y se concilia contra el libro.
 */
@Injectable()
export class BancosService {
  constructor(private prisma: PrismaService, private tenantScope: TenantScopeService) {}

  // ───────────── cuentas ─────────────

  async cuentas(tenantId: Tenant) {
    const alcance = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    const cuentas = await this.prisma.cuentaBancaria.findMany({
      where: alcance ? { sucursalId: { in: alcance } } : {},
      orderBy: [{ activa: 'desc' }, { nombre: 'asc' }],
      include: { cuentaContable: { select: { codigo: true, nombre: true } } },
    });
    const saldos = await this.saldos(cuentas.map((x) => x.id));
    const sinConciliar = await this.prisma.lineaEstadoCuenta.groupBy({
      by: ['cuentaBancariaId'], where: { cuentaBancariaId: { in: cuentas.map((x) => x.id) }, movimiento: null }, _count: true,
    });
    const porConciliar = new Map(sinConciliar.map((s) => [s.cuentaBancariaId, s._count]));
    return cuentas.map((x) => ({ ...x, saldo: p(c(x.saldoInicial) + (saldos.get(x.id) ?? 0)), lineasSinConciliar: porConciliar.get(x.id) ?? 0 }));
  }

  async crearCuenta(dto: CuentaBancariaDto, tenantId: Tenant) {
    await this.validarCuentaContable(dto.cuentaContableId);
    await this.asegurarSucursal(dto.sucursalId, tenantId);
    return this.prisma.cuentaBancaria.create({
      data: {
        nombre: dto.nombre.trim(), banco: dto.banco || null, ultimos4: dto.ultimos4 || null, saldoInicial: dto.saldoInicial ?? 0,
        fechaInicial: aColumna(dto.fechaInicial), cuentaContableId: dto.cuentaContableId ?? null, sucursalId: dto.sucursalId ?? null,
        activa: dto.activa ?? true,
      },
    });
  }

  async actualizarCuenta(id: number, dto: CuentaBancariaDto, tenantId: Tenant) {
    await this.cuenta(id, tenantId);
    await this.validarCuentaContable(dto.cuentaContableId);
    await this.asegurarSucursal(dto.sucursalId, tenantId);
    return this.prisma.cuentaBancaria.update({
      where: { id },
      data: {
        nombre: dto.nombre.trim(), banco: dto.banco || null, ultimos4: dto.ultimos4 || null, saldoInicial: dto.saldoInicial ?? 0,
        fechaInicial: aColumna(dto.fechaInicial), cuentaContableId: dto.cuentaContableId ?? null, sucursalId: dto.sucursalId ?? null,
        activa: dto.activa ?? true,
      },
    });
  }

  // ───────────── libro ─────────────

  async movimientos(cuentaId: number, query: { desde?: string; hasta?: string; estatus?: string }, tenantId: Tenant) {
    const cuenta = await this.cuenta(cuentaId, tenantId);
    const hasta = esDia(query.hasta) ? query.hasta : hoy();
    const desde = esDia(query.desde) ? query.desde : sumarDias(hasta, -60);
    const antes = await this.saldos([cuentaId], desde);
    const movs = await this.prisma.movimientoBancario.findMany({
      where: { cuentaBancariaId: cuentaId, fecha: { gte: aColumna(desde), lte: aColumna(hasta) }, ...(query.estatus === 'TODOS' ? {} : { estatus: 'ACTIVO' }) },
      orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
      include: { origenes: true, linea: { select: { id: true, fecha: true, descripcion: true } }, cuentaContable: { select: { codigo: true, nombre: true } } },
    });
    // Saldo corrido sobre los movimientos vivos.
    let saldo = c(cuenta.saldoInicial) + (antes.get(cuentaId) ?? 0);
    const saldoInicial = saldo;
    const filas = movs.map((m) => {
      if (m.estatus === 'ACTIVO') saldo += m.tipo === 'DEPOSITO' ? c(m.monto) : -c(m.monto);
      return { ...m, saldo: m.estatus === 'ACTIVO' ? p(saldo) : null };
    });
    return { desde, hasta, saldoInicial: p(saldoInicial), saldoFinal: p(saldo), movimientos: filas.reverse() };
  }

  async movimientoManual(dto: MovimientoManualDto, userId: number, tenantId: Tenant) {
    const cuenta = await this.cuenta(dto.cuentaBancariaId, tenantId);
    if (!cuenta.activa) throw new BadRequestException('La cuenta bancaria está dada de baja');
    await this.validarCuentaContable(dto.cuentaContableId);
    return this.prisma.movimientoBancario.create({
      data: {
        cuentaBancariaId: cuenta.id, fecha: aColumna(dto.fecha), tipo: dto.tipo, monto: dto.monto, descripcion: dto.descripcion.trim(),
        referencia: dto.referencia || null, cuentaContableId: dto.cuentaContableId, usuarioId: userId,
      },
    });
  }

  /** Cancela el movimiento: los documentos que llevaba vuelven a "por registrar". */
  async cancelarMovimiento(id: number, userId: number, tenantId: Tenant) {
    const mov = await this.prisma.movimientoBancario.findUnique({ where: { id }, include: { origenes: true } });
    if (!mov) throw new NotFoundException('Movimiento no encontrado');
    await this.cuenta(mov.cuentaBancariaId, tenantId);
    if (mov.estatus !== 'ACTIVO') throw new BadRequestException('El movimiento ya está cancelado');
    const nomina = mov.origenes.find((o) => o.origenTipo === 'NOMINA');
    if (nomina) {
      const n = await this.prisma.nomina.findUnique({ where: { id: nomina.origenId }, select: { folio: true, cuentaBancariaId: true } });
      if (n?.cuentaBancariaId) throw new BadRequestException(`Es el pago de la nómina ${n.folio}: se pagó desde esta cuenta`);
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.movimientoBancarioOrigen.deleteMany({ where: { movimientoId: id } });
      return tx.movimientoBancario.update({
        where: { id },
        data: {
          estatus: 'CANCELADO', lineaEstadoId: null, conciliadoAt: null, canceladoAt: new Date(), canceladoPorId: userId,
          // Lo que llevaba queda escrito en la descripción para la historia.
          descripcion: mov.origenes.length
            ? `${mov.descripcion} [${mov.origenes.map((o) => `${o.origenTipo} ${o.origenId}`).join(', ')}]`.slice(0, 255)
            : mov.descripcion,
        },
      });
    });
  }

  // ───────────── por registrar ─────────────

  async pendientes(query: { desde?: string; hasta?: string }, tenantId: Tenant): Promise<PendienteBanco[]> {
    const hasta = esDia(query.hasta) ? query.hasta : hoy();
    const desde = esDia(query.desde) ? query.desde : sumarDias(hasta, -60);
    const alcance = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    const enAlcance = (s: number | null) => !alcance || (s != null && alcance.includes(s));
    const fechaCol = { gte: aColumna(desde), lte: aColumna(hasta) };

    const out: PendienteBanco[] = [];
    const pagos = await this.prisma.ventaPago.findMany({
      where: { metodoPago: { notIn: ['EFECTIVO', 'MIXTO'] }, venta: { estatus: { not: 'CANCELADA' }, createdAt: holgura(desde, hasta) } },
      include: { venta: { select: { folio: true, createdAt: true, sucursalId: true } } },
    });
    for (const pg of pagos) {
      const fecha = diaDeNegocio(pg.venta.createdAt);
      if (fecha < desde || fecha > hasta || !enAlcance(pg.venta.sucursalId)) continue;
      out.push({ origenTipo: 'VENTA_PAGO', origenId: pg.id, tipo: 'DEPOSITO', fecha, monto: Number(pg.monto), metodo: pg.metodoPago,
        descripcion: `Venta ${pg.venta.folio}`, referencia: pg.referencia, sucursalId: pg.venta.sucursalId });
    }
    const abonos = await this.prisma.cuentaCobrarAbono.findMany({
      where: { metodoPago: { notIn: ['EFECTIVO', 'MIXTO'] }, fechaAbono: fechaCol },
      include: { cuenta: { select: { venta: { select: { folio: true, sucursalId: true } }, cliente: { select: { nombreComercial: true, razonSocial: true } } } } },
    });
    for (const a of abonos) {
      if (!enAlcance(a.cuenta.venta.sucursalId)) continue;
      out.push({ origenTipo: 'ABONO_CXC', origenId: a.id, tipo: 'DEPOSITO', fecha: diaDeColumna(a.fechaAbono), monto: Number(a.monto), metodo: a.metodoPago,
        descripcion: `Cobro de ${a.cuenta.venta.folio} · ${a.cuenta.cliente.nombreComercial || a.cuenta.cliente.razonSocial || ''}`, referencia: a.referencia,
        sucursalId: a.cuenta.venta.sucursalId });
    }
    const pagosProv = await this.prisma.cuentaPagarPago.findMany({
      where: { metodoPago: { notIn: ['EFECTIVO', 'MIXTO'] }, fechaPago: fechaCol },
      include: { cuenta: { select: { sucursalId: true, proveedor: { select: { razonSocial: true } }, facturaProveedor: { select: { folio: true } } } } },
    });
    for (const pg of pagosProv) {
      if (!enAlcance(pg.cuenta.sucursalId)) continue;
      out.push({ origenTipo: 'PAGO_CXP', origenId: pg.id, tipo: 'RETIRO', fecha: diaDeColumna(pg.fechaPago), monto: Number(pg.monto), metodo: pg.metodoPago,
        descripcion: `Pago a ${pg.cuenta.proveedor.razonSocial}, factura ${pg.cuenta.facturaProveedor.folio}`, referencia: pg.referencia,
        sucursalId: pg.cuenta.sucursalId });
    }
    const nominas = await this.prisma.nomina.findMany({
      where: { estatus: 'PAGADA', metodoPago: { not: 'EFECTIVO' }, cuentaBancariaId: null, fechaPago: fechaCol },
    });
    for (const n of nominas) {
      if (!enAlcance(n.sucursalId)) continue;
      out.push({ origenTipo: 'NOMINA', origenId: n.id, tipo: 'RETIRO', fecha: diaDeColumna(n.fechaPago!), monto: Number(n.neto), metodo: n.metodoPago || '',
        descripcion: `Nómina ${n.folio}`, referencia: null, sucursalId: n.sucursalId });
    }

    const registrados = await this.prisma.movimientoBancarioOrigen.findMany({
      where: { OR: ORIGENES.map((t) => ({ origenTipo: t, origenId: { in: out.filter((x) => x.origenTipo === t).map((x) => x.origenId) } })) },
      select: { origenTipo: true, origenId: true },
    });
    const ya = new Set(registrados.map((r) => `${r.origenTipo}:${r.origenId}`));
    return out.filter((x) => x.monto > 0 && !ya.has(`${x.origenTipo}:${x.origenId}`)).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.origenId - b.origenId);
  }

  /**
   * Lleva documentos "por registrar" a una cuenta: uno por movimiento, o todos juntos en
   * uno (el depósito de la terminal junta las ventas con tarjeta del día).
   */
  async registrarPendientes(dto: RegistrarPendientesDto, userId: number, tenantId: Tenant) {
    const cuenta = await this.cuenta(dto.cuentaBancariaId, tenantId);
    if (!cuenta.activa) throw new BadRequestException('La cuenta bancaria está dada de baja');
    const llaves = new Set(dto.items.map((i) => `${i.origenTipo}:${i.origenId}`));
    if (llaves.size !== dto.items.length) throw new BadRequestException('Hay documentos repetidos');

    // Se vuelven a leer de la base: el monto y el tipo nunca vienen del navegador.
    const fechas = await this.fechasDe(dto.items);
    if (!fechas) throw new BadRequestException('Alguno de los documentos ya no existe');
    const pendientes = (await this.pendientes(fechas, tenantId)).filter((x) => llaves.has(`${x.origenTipo}:${x.origenId}`));
    if (pendientes.length !== dto.items.length) {
      throw new ConflictException('Alguno de los documentos ya se registró en un banco o ya no está por registrar. Actualiza la lista.');
    }
    if (dto.agrupar && new Set(pendientes.map((x) => x.tipo)).size > 1) {
      throw new BadRequestException('No se pueden juntar depósitos y retiros en un solo movimiento');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const grupos = dto.agrupar ? [pendientes] : pendientes.map((x) => [x]);
        const creados = [];
        for (const g of grupos) {
          const total = g.reduce((s, x) => s + c(x.monto), 0);
          const unico = g.length === 1 ? g[0] : null;
          creados.push(
            await tx.movimientoBancario.create({
              data: {
                cuentaBancariaId: cuenta.id,
                fecha: aColumna(dto.agrupar && dto.fecha ? dto.fecha : g.map((x) => x.fecha).sort().at(-1)!),
                tipo: g[0].tipo,
                monto: p(total),
                descripcion: (dto.agrupar && dto.descripcion) || (unico ? unico.descripcion : `${g.length} documentos: ${g.map((x) => x.descripcion).join('; ')}`).slice(0, 255),
                referencia: (dto.agrupar && dto.referencia) || unico?.referencia || null,
                usuarioId: userId,
                origenes: { create: g.map((x) => ({ origenTipo: x.origenTipo, origenId: x.origenId, monto: x.monto })) },
              },
            }),
          );
        }
        return creados;
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Alguno de los documentos se acaba de registrar en otro movimiento. Actualiza la lista.');
      }
      throw e;
    }
  }

  // ───────────── estado de cuenta y conciliación ─────────────

  /**
   * Importa el CSV del estado de cuenta. Encabezados reconocidos (cualquier orden, sin
   * importar mayúsculas ni acentos): fecha; descripción o concepto; referencia; cargo o
   * retiro; abono o depósito; o un solo "monto"/"importe" con signo. Las líneas ya
   * importadas se saltan.
   */
  async importarEstado(cuentaId: number, dto: ImportarEstadoDto, tenantId: Tenant) {
    const cuenta = await this.cuenta(cuentaId, tenantId);
    const texto = dto.csv.replace(/^\uFEFF/, '');
    const primera = texto.split(/\r?\n/, 1)[0] ?? '';
    const sep = [';', '\t', ','].sort((a, b) => primera.split(b).length - primera.split(a).length)[0];
    const filas = parseCsv(texto, sep).filter((r) => r.some((x) => x.trim() !== ''));
    if (filas.length < 2) throw new BadRequestException('El archivo no tiene líneas');

    const norm = (h: string) => h.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '');
    const enc = filas[0].map(norm);
    const col = (nombres: string[]) => {
      const i = enc.findIndex((h) => nombres.includes(h));
      return i < 0 ? null : i;
    };
    const iFecha = col(['fecha', 'date', 'fechaoperacion', 'fechadeoperacion']);
    const iDesc = col(['descripcion', 'concepto', 'description', 'detalle']);
    const iRef = col(['referencia', 'reference', 'ref', 'folio']);
    const iCargo = col(['cargo', 'cargos', 'retiro', 'retiros', 'debito']);
    const iAbono = col(['abono', 'abonos', 'deposito', 'depositos', 'credito']);
    const iMonto = col(['monto', 'importe', 'amount']);
    if (iFecha === null || (iMonto === null && iCargo === null && iAbono === null)) {
      throw new BadRequestException('No reconozco las columnas: el archivo debe tener "fecha" y "cargo"/"abono" o "monto"');
    }

    const dinero = (v?: string) => {
      const s = String(v ?? '').replace(/[$\s,]/g, '');
      const neg = /^\(.*\)$/.test(s);
      const n = Number(s.replace(/[()]/g, ''));
      return Number.isFinite(n) ? Math.round(n * 100) * (neg ? -1 : 1) : 0;
    };
    const lineas: { fecha: Date; descripcion: string; referencia: string | null; monto: number; huella: string }[] = [];
    const repetidas = new Map<string, number>();
    let saltadas = 0;
    for (const r of filas.slice(1)) {
      const fecha = leerFecha(r[iFecha] ?? '');
      const monto = iMonto !== null ? dinero(r[iMonto]) : dinero(r[iAbono!]) - Math.abs(dinero(r[iCargo!]));
      if (!fecha || monto === 0) { saltadas++; continue; }
      const descripcion = (iDesc !== null ? (r[iDesc] ?? '').trim() : '') || '—';
      const referencia = iRef !== null ? (r[iRef] ?? '').trim() || null : null;
      // Dos líneas idénticas del mismo archivo (dos comisiones iguales el mismo día) son dos
      // líneas: la huella lleva cuántas veces se repitió.
      const base = `${cuenta.id}|${fecha}|${monto}|${descripcion}|${referencia ?? ''}`;
      const n = (repetidas.get(base) ?? 0) + 1;
      repetidas.set(base, n);
      lineas.push({ fecha: aColumna(fecha), descripcion: descripcion.slice(0, 255), referencia: referencia?.slice(0, 100) ?? null, monto: p(monto), huella: createHash('sha256').update(`${base}#${n}`).digest('hex') });
    }
    const res = await this.prisma.lineaEstadoCuenta.createMany({
      data: lineas.map((l) => ({ ...l, cuentaBancariaId: cuenta.id })),
      skipDuplicates: true,
    });
    return { importadas: res.count, repetidas: lineas.length - res.count, saltadas };
  }

  /** Concilia cada línea abierta con un movimiento abierto del mismo monto a ±dias días. */
  async conciliarAuto(cuentaId: number, dias: number, tenantId: Tenant) {
    await this.cuenta(cuentaId, tenantId);
    const lineas = await this.prisma.lineaEstadoCuenta.findMany({ where: { cuentaBancariaId: cuentaId, movimiento: null }, orderBy: [{ fecha: 'asc' }, { id: 'asc' }] });
    const movs = await this.prisma.movimientoBancario.findMany({ where: { cuentaBancariaId: cuentaId, estatus: 'ACTIVO', lineaEstadoId: null } });
    const libres = new Set(movs.map((m) => m.id));
    const ms = 86_400_000;
    let conciliadas = 0;
    for (const l of lineas) {
      const firmado = c(l.monto);
      const candidato = movs
        .filter((m) => libres.has(m.id) && (m.tipo === 'DEPOSITO' ? c(m.monto) : -c(m.monto)) === firmado)
        .map((m) => ({ m, dist: Math.abs(m.fecha.getTime() - l.fecha.getTime()) / ms }))
        .filter((x) => x.dist <= dias)
        .sort((a, b) => a.dist - b.dist || a.m.id - b.m.id)[0];
      if (!candidato) continue;
      await this.prisma.movimientoBancario.update({ where: { id: candidato.m.id }, data: { lineaEstadoId: l.id, conciliadoAt: new Date() } });
      libres.delete(candidato.m.id);
      conciliadas++;
    }
    return { conciliadas, pendientes: lineas.length - conciliadas };
  }

  async conciliar(lineaId: number, movimientoId: number, tenantId: Tenant) {
    const linea = await this.linea(lineaId, tenantId);
    const mov = await this.prisma.movimientoBancario.findUnique({ where: { id: movimientoId } });
    if (!mov) throw new NotFoundException('Movimiento no encontrado');
    if (linea.movimiento) throw new BadRequestException('La línea ya está conciliada');
    if (mov.lineaEstadoId || mov.estatus !== 'ACTIVO') throw new BadRequestException('El movimiento ya está conciliado o cancelado');
    if (mov.cuentaBancariaId !== linea.cuentaBancariaId) throw new BadRequestException('El movimiento es de otra cuenta');
    const firmado = mov.tipo === 'DEPOSITO' ? c(mov.monto) : -c(mov.monto);
    if (firmado !== c(linea.monto)) {
      throw new BadRequestException(`Los montos no coinciden: el banco dice $${Number(linea.monto).toFixed(2)} y el libro $${p(firmado).toFixed(2)}`);
    }
    return this.prisma.movimientoBancario.update({ where: { id: mov.id }, data: { lineaEstadoId: linea.id, conciliadoAt: new Date() } });
  }

  async desconciliar(lineaId: number, tenantId: Tenant) {
    const linea = await this.linea(lineaId, tenantId);
    if (!linea.movimiento) throw new BadRequestException('La línea no está conciliada');
    return this.prisma.movimientoBancario.update({ where: { id: linea.movimiento.id }, data: { lineaEstadoId: null, conciliadoAt: null } });
  }

  /** Para comisiones e intereses: el movimiento del libro sale de la línea del banco, ya conciliado. */
  async movimientoDesdeLinea(lineaId: number, dto: MovimientoDesdeLineaDto, userId: number, tenantId: Tenant) {
    const linea = await this.linea(lineaId, tenantId);
    if (linea.movimiento) throw new BadRequestException('La línea ya está conciliada');
    await this.validarCuentaContable(dto.cuentaContableId);
    const monto = c(linea.monto);
    return this.prisma.movimientoBancario.create({
      data: {
        cuentaBancariaId: linea.cuentaBancariaId, fecha: linea.fecha, tipo: monto > 0 ? 'DEPOSITO' : 'RETIRO', monto: p(Math.abs(monto)),
        descripcion: (dto.descripcion || linea.descripcion).slice(0, 255), referencia: linea.referencia, cuentaContableId: dto.cuentaContableId,
        usuarioId: userId, lineaEstadoId: linea.id, conciliadoAt: new Date(),
      },
    });
  }

  async borrarLinea(lineaId: number, tenantId: Tenant) {
    const linea = await this.linea(lineaId, tenantId);
    if (linea.movimiento) throw new BadRequestException('Desconcilia la línea antes de borrarla');
    await this.prisma.lineaEstadoCuenta.delete({ where: { id: lineaId } });
    return { borrada: true };
  }

  /** Resumen de la conciliación con lo que falta de cada lado. */
  async conciliacion(cuentaId: number, tenantId: Tenant) {
    const cuenta = await this.cuenta(cuentaId, tenantId);
    const saldos = await this.saldos([cuentaId]);
    const lineas = await this.prisma.lineaEstadoCuenta.findMany({ where: { cuentaBancariaId: cuentaId, movimiento: null }, orderBy: { fecha: 'asc' } });
    const movimientos = await this.prisma.movimientoBancario.findMany({ where: { cuentaBancariaId: cuentaId, estatus: 'ACTIVO', lineaEstadoId: null }, orderBy: { fecha: 'asc' } });
    const conciliadas = await this.prisma.lineaEstadoCuenta.findMany({
      where: { cuentaBancariaId: cuentaId, movimiento: { isNot: null } }, orderBy: { fecha: 'desc' }, take: 50,
      include: { movimiento: { select: { id: true, fecha: true, descripcion: true, tipo: true, monto: true } } },
    });
    return {
      saldoLibros: p(c(cuenta.saldoInicial) + (saldos.get(cuentaId) ?? 0)),
      lineasSinConciliar: lineas,
      sumaLineasSinConciliar: p(lineas.reduce((s, l) => s + c(l.monto), 0)),
      movimientosSinConciliar: movimientos,
      sumaMovimientosSinConciliar: p(movimientos.reduce((s, m) => s + (m.tipo === 'DEPOSITO' ? c(m.monto) : -c(m.monto)), 0)),
      conciliadas,
    };
  }

  // ───────────── auxiliares ─────────────

  /** Movimientos vivos por cuenta (depósitos − retiros), en centavos; antes de `antesDe` si se da. */
  private async saldos(ids: number[], antesDe?: string) {
    if (!ids.length) return new Map<number, number>();
    const filas = await this.prisma.movimientoBancario.groupBy({
      by: ['cuentaBancariaId', 'tipo'],
      where: { cuentaBancariaId: { in: ids }, estatus: 'ACTIVO', ...(antesDe ? { fecha: { lt: aColumna(antesDe) } } : {}) },
      _sum: { monto: true },
    });
    const out = new Map<number, number>();
    for (const f of filas) out.set(f.cuentaBancariaId, (out.get(f.cuentaBancariaId) ?? 0) + (f.tipo === 'DEPOSITO' ? 1 : -1) * c(f._sum.monto));
    return out;
  }

  private async cuenta(id: number, tenantId: Tenant) {
    const cuenta = await this.prisma.cuentaBancaria.findUnique({ where: { id } });
    if (!cuenta) throw new NotFoundException('Cuenta bancaria no encontrada');
    const alcance = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    if (alcance && (cuenta.sucursalId == null || !alcance.includes(cuenta.sucursalId))) throw new NotFoundException('Cuenta bancaria no encontrada');
    return cuenta;
  }

  private async linea(id: number, tenantId: Tenant) {
    const linea = await this.prisma.lineaEstadoCuenta.findUnique({ where: { id }, include: { movimiento: { select: { id: true } } } });
    if (!linea) throw new NotFoundException('Línea no encontrada');
    await this.cuenta(linea.cuentaBancariaId, tenantId);
    return linea;
  }

  private async asegurarSucursal(sucursalId: number | null | undefined, tenantId: Tenant) {
    const alcance = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    if (alcance && (sucursalId == null || !alcance.includes(sucursalId))) throw new BadRequestException('Elige una sucursal tuya');
  }

  private async validarCuentaContable(id?: number | null) {
    if (id == null) return;
    const cta = await this.prisma.cuentaContable.findUnique({ where: { id } });
    if (!cta || !cta.activo) throw new BadRequestException('La cuenta contable no existe o está dada de baja');
    if (!cta.esDetalle) throw new BadRequestException(`La cuenta ${cta.codigo} es de grupo: elige una subcuenta`);
  }

  /** Rango de fechas que cubre los documentos pedidos (para releerlos como pendientes). */
  private async fechasDe(items: OrigenDto[]) {
    const dias: string[] = [];
    const ids = (t: string) => items.filter((i) => i.origenTipo === t).map((i) => i.origenId);
    for (const v of await this.prisma.ventaPago.findMany({ where: { id: { in: ids('VENTA_PAGO') } }, select: { venta: { select: { createdAt: true } } } })) dias.push(diaDeNegocio(v.venta.createdAt));
    for (const a of await this.prisma.cuentaCobrarAbono.findMany({ where: { id: { in: ids('ABONO_CXC') } }, select: { fechaAbono: true } })) dias.push(diaDeColumna(a.fechaAbono));
    for (const x of await this.prisma.cuentaPagarPago.findMany({ where: { id: { in: ids('PAGO_CXP') } }, select: { fechaPago: true } })) dias.push(diaDeColumna(x.fechaPago));
    for (const n of await this.prisma.nomina.findMany({ where: { id: { in: ids('NOMINA') } }, select: { fechaPago: true } })) if (n.fechaPago) dias.push(diaDeColumna(n.fechaPago));
    if (dias.length !== items.length) return null;
    dias.sort();
    return { desde: dias[0], hasta: dias[dias.length - 1] };
  }
}

const ORIGENES = ['VENTA_PAGO', 'ABONO_CXC', 'PAGO_CXP', 'NOMINA'] as const;

/** CSV con comillas ("a, b" y "" dentro). */
export function parseCsv(texto: string, sep: string): string[][] {
  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = '';
  let comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (comillas) {
      if (ch === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (ch === '"') comillas = false;
      else campo += ch;
    } else if (ch === '"') comillas = true;
    else if (ch === sep) { fila.push(campo); campo = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texto[i + 1] === '\n') i++;
      fila.push(campo); filas.push(fila); fila = []; campo = '';
    } else campo += ch;
  }
  if (campo !== '' || fila.length) { fila.push(campo); filas.push(fila); }
  return filas;
}

/** AAAA-MM-DD, DD/MM/AAAA, DD-MM-AAAA, DD/MM/AA o AAAA/MM/DD → AAAA-MM-DD. */
export function leerFecha(valor: string): string | null {
  const v = valor.trim();
  let a: number, m: number, d: number;
  let r = v.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (r) { a = +r[1]; m = +r[2]; d = +r[3]; }
  else if ((r = v.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2}|\d{4})$/))) { d = +r[1]; m = +r[2]; a = r[3].length === 2 ? 2000 + +r[3] : +r[3]; }
  else return null;
  const f = new Date(Date.UTC(a, m - 1, d));
  if (f.getUTCFullYear() !== a || f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d) return null;
  return f.toISOString().slice(0, 10);
}
