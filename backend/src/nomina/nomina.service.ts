import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { siguienteFolio } from '../common/services/inventario-lotes.service';
import { aColumna, c, diaDeColumna, hoy, p } from '../common/utils/fechas';
import { PARAMETROS_NOMINA, ParametrosNomina, RenglonIsr, calcularLinea } from './calculo-nomina';
import { AjustarLineaDto, ConstruirNominaDto, EmpleadoDto, MarcarAsistenciaDto, PagarNominaDto, TarifaIsrDto } from './nomina.dto';

type Tx = Prisma.TransactionClient;
type Tenant = number | null | undefined;

/**
 * Personal y nómina calculada, sin timbrar (Fase 3, ADR-013). Días pagados = días del
 * periodo en que estuvo contratado − faltas. Al pagarla, su póliza (sueldos y cuotas
 * patronales contra neto, ISR retenido e IMSS por pagar) la genera Contabilidad.
 */
@Injectable()
export class NominaService {
  constructor(private prisma: PrismaService, private tenantScope: TenantScopeService) {}

  // ───────────── parámetros ─────────────

  async parametros() {
    const guardados = new Map((await this.prisma.parametroNomina.findMany()).map((x) => [x.clave, Number(x.valor)]));
    const tarifa = await this.prisma.tarifaIsr.findMany({ orderBy: { limiteInferior: 'asc' } });
    return {
      parametros: Object.entries(PARAMETROS_NOMINA).map(([clave, d]) => ({
        clave, etiqueta: d.etiqueta, predeterminado: d.predeterminado, valor: guardados.get(clave) ?? d.predeterminado,
      })),
      tarifa: tarifa.map((t) => ({ limiteInferior: Number(t.limiteInferior), cuotaFija: Number(t.cuotaFija), porcentaje: Number(t.porcentaje) })),
    };
  }

  async guardarParametros(valores: Record<string, number>) {
    for (const [clave, valor] of Object.entries(valores)) {
      if (!(clave in PARAMETROS_NOMINA)) throw new BadRequestException(`Parámetro desconocido: ${clave}`);
      if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0) throw new BadRequestException(`Valor no válido para ${clave}`);
    }
    await this.prisma.$transaction(
      Object.entries(valores).map(([clave, valor]) => this.prisma.parametroNomina.upsert({ where: { clave }, update: { valor }, create: { clave, valor } })),
    );
    return this.parametros();
  }

  async guardarTarifa(dto: TarifaIsrDto) {
    const filas = [...dto.renglones].sort((a, b) => a.limiteInferior - b.limiteInferior);
    for (let i = 1; i < filas.length; i++) {
      if (filas[i].limiteInferior === filas[i - 1].limiteInferior) throw new BadRequestException('Hay dos renglones con el mismo límite inferior');
      if (filas[i].cuotaFija < filas[i - 1].cuotaFija) throw new BadRequestException('La cuota fija debe crecer con el límite inferior');
    }
    if (filas[0].limiteInferior > 0.01) throw new BadRequestException('La tarifa debe empezar en $0.01');
    await this.prisma.$transaction([this.prisma.tarifaIsr.deleteMany(), this.prisma.tarifaIsr.createMany({ data: filas })]);
    return this.parametros();
  }

  private async cargarCalculo(db: Tx | PrismaService = this.prisma): Promise<{ prm: ParametrosNomina; tarifa: RenglonIsr[] }> {
    const guardados = new Map((await db.parametroNomina.findMany()).map((x) => [x.clave, Number(x.valor)]));
    const prm = Object.fromEntries(Object.entries(PARAMETROS_NOMINA).map(([k, d]) => [k, guardados.get(k) ?? d.predeterminado])) as unknown as ParametrosNomina;
    const tarifa = (await db.tarifaIsr.findMany()).map((t) => ({ limiteInferior: Number(t.limiteInferior), cuotaFija: Number(t.cuotaFija), porcentaje: Number(t.porcentaje) }));
    if (!tarifa.length) throw new BadRequestException('Falta capturar la tarifa del ISR en Nómina → Parámetros');
    return { prm, tarifa };
  }

  // ───────────── empleados ─────────────

  async empleados(query: { activo?: string; search?: string }, tenantId: Tenant) {
    const alcance = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    const where: Prisma.EmpleadoWhereInput = {};
    if (alcance) where.sucursalId = { in: alcance };
    if (query.activo === 'true') where.activo = true;
    if (query.activo === 'false') where.activo = false;
    if (query.search) where.OR = [{ nombre: { contains: query.search, mode: 'insensitive' } }, { numero: { contains: query.search, mode: 'insensitive' } }];
    return this.prisma.empleado.findMany({ where, orderBy: [{ activo: 'desc' }, { nombre: 'asc' }] });
  }

  async crearEmpleado(dto: EmpleadoDto, tenantId: Tenant) {
    await this.validarEmpleado(dto, null, tenantId);
    return this.prisma.empleado.create({ data: this.datosEmpleado(dto) });
  }

  async actualizarEmpleado(id: number, dto: EmpleadoDto, tenantId: Tenant) {
    await this.empleado(id, tenantId);
    await this.validarEmpleado(dto, id, tenantId);
    return this.prisma.empleado.update({ where: { id }, data: this.datosEmpleado(dto) });
  }

  private datosEmpleado(dto: EmpleadoDto) {
    return {
      numero: dto.numero.trim(), nombre: dto.nombre.trim(), rfc: dto.rfc || null, curp: dto.curp || null, nss: dto.nss || null,
      puesto: dto.puesto || null, sucursalId: dto.sucursalId ?? null, fechaIngreso: aColumna(dto.fechaIngreso),
      fechaBaja: dto.fechaBaja ? aColumna(dto.fechaBaja) : null, salarioDiario: dto.salarioDiario, periodicidad: dto.periodicidad,
      usuarioId: dto.usuarioId ?? null,
      // Con fecha de baja deja de salir en las nóminas que empiezan después.
      activo: dto.fechaBaja ? false : dto.activo ?? true,
    };
  }

  private async validarEmpleado(dto: EmpleadoDto, id: number | null, tenantId: Tenant) {
    if (dto.fechaBaja && dto.fechaBaja < dto.fechaIngreso) throw new BadRequestException('La fecha de baja es anterior al ingreso');
    const repetido = await this.prisma.empleado.findFirst({ where: { numero: dto.numero.trim(), ...(id ? { id: { not: id } } : {}) } });
    if (repetido) throw new BadRequestException(`El número ${dto.numero} ya es de ${repetido.nombre}`);
    if (dto.usuarioId) {
      const otro = await this.prisma.empleado.findFirst({ where: { usuarioId: dto.usuarioId, ...(id ? { id: { not: id } } : {}) } });
      if (otro) throw new BadRequestException(`Ese usuario ya está ligado a ${otro.nombre}`);
    }
    const alcance = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    if (alcance && (dto.sucursalId == null || !alcance.includes(dto.sucursalId))) throw new BadRequestException('Elige una sucursal tuya');
  }

  private async empleado(id: number, tenantId: Tenant) {
    const e = await this.prisma.empleado.findUnique({ where: { id } });
    const alcance = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    if (!e || (alcance && (e.sucursalId == null || !alcance.includes(e.sucursalId)))) throw new NotFoundException('Empleado no encontrado');
    return e;
  }

  // ───────────── asistencia ─────────────

  /** Empleados contratados ese día con lo que se les marcó (sin marca = asistencia). */
  async asistencia(fecha: string, tenantId: Tenant) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) throw new BadRequestException('Fecha AAAA-MM-DD');
    const dia = aColumna(fecha);
    const alcance = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    const empleados = await this.prisma.empleado.findMany({
      where: {
        fechaIngreso: { lte: dia },
        OR: [{ fechaBaja: null }, { fechaBaja: { gte: dia } }],
        ...(alcance ? { sucursalId: { in: alcance } } : {}),
      },
      orderBy: { nombre: 'asc' },
      include: { asistencias: { where: { fecha: dia } } },
    });
    return empleados.map((e) => ({
      empleadoId: e.id, numero: e.numero, nombre: e.nombre, puesto: e.puesto,
      estatus: e.asistencias[0]?.estatus ?? null, notas: e.asistencias[0]?.notas ?? null,
    }));
  }

  async marcarAsistencia(dto: MarcarAsistenciaDto, tenantId: Tenant) {
    const dia = aColumna(dto.fecha);
    for (const reg of dto.registros) await this.empleado(reg.empleadoId, tenantId);
    // Un día de una nómina pagada ya no cambia.
    const pagada = await this.prisma.nominaLinea.findFirst({
      where: { empleadoId: { in: dto.registros.map((r) => r.empleadoId) }, nomina: { estatus: 'PAGADA', fechaInicio: { lte: dia }, fechaFin: { gte: dia } } },
      include: { nomina: { select: { folio: true } } },
    });
    if (pagada) throw new BadRequestException(`El día ${dto.fecha} ya se pagó en la nómina ${pagada.nomina.folio}`);
    await this.prisma.$transaction(
      dto.registros.map((r) =>
        this.prisma.asistencia.upsert({
          where: { empleadoId_fecha: { empleadoId: r.empleadoId, fecha: dia } },
          update: { estatus: r.estatus, notas: r.notas || null },
          create: { empleadoId: r.empleadoId, fecha: dia, estatus: r.estatus, notas: r.notas || null },
        }),
      ),
    );
    return { marcados: dto.registros.length };
  }

  // ───────────── nóminas ─────────────

  async nominas(query: { estatus?: string }, tenantId: Tenant) {
    const alcance = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    return this.prisma.nomina.findMany({
      where: { ...(query.estatus ? { estatus: query.estatus } : {}), ...(alcance ? { sucursalId: { in: alcance } } : {}) },
      orderBy: [{ fechaInicio: 'desc' }, { id: 'desc' }],
      take: 100,
      include: { _count: { select: { lineas: true } } },
    });
  }

  async nomina(id: number, tenantId: Tenant) {
    const n = await this.prisma.nomina.findUnique({
      where: { id },
      include: { lineas: { include: { empleado: { select: { numero: true, nombre: true, puesto: true, rfc: true, nss: true } } }, orderBy: { empleado: { nombre: 'asc' } } } },
    });
    const alcance = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    if (!n || (alcance && (n.sucursalId == null || !alcance.includes(n.sucursalId)))) throw new NotFoundException('Nómina no encontrada');
    return n;
  }

  /** Borrador con cada empleado activo de esa periodicidad (y sucursal, si se da). */
  async construir(dto: ConstruirNominaDto, userId: number, tenantId: Tenant) {
    if (dto.fechaFin < dto.fechaInicio) throw new BadRequestException('El periodo termina antes de empezar');
    const dias = (aColumna(dto.fechaFin).getTime() - aColumna(dto.fechaInicio).getTime()) / 86_400_000 + 1;
    if (dias > 31) throw new BadRequestException('El periodo es de más de 31 días');
    const alcance = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    if (alcance && (dto.sucursalId == null || !alcance.includes(dto.sucursalId))) throw new BadRequestException('Elige una sucursal tuya');
    const inicio = aColumna(dto.fechaInicio);
    const fin = aColumna(dto.fechaFin);

    const encimada = await this.prisma.nomina.findFirst({
      where: { periodicidad: dto.periodicidad, sucursalId: dto.sucursalId ?? null, estatus: { not: 'CANCELADA' }, fechaInicio: { lte: fin }, fechaFin: { gte: inicio } },
    });
    if (encimada) throw new BadRequestException(`El periodo se encima con la nómina ${encimada.folio}`);

    const empleados = await this.prisma.empleado.findMany({
      where: {
        periodicidad: dto.periodicidad,
        fechaIngreso: { lte: fin },
        OR: [{ fechaBaja: null, activo: true }, { fechaBaja: { gte: inicio } }],
        ...(dto.sucursalId ? { sucursalId: dto.sucursalId } : {}),
      },
      orderBy: { nombre: 'asc' },
    });
    if (!empleados.length) throw new BadRequestException('No hay empleados activos con esa periodicidad');

    const { prm, tarifa } = await this.cargarCalculo();
    const faltas = await this.prisma.asistencia.groupBy({
      by: ['empleadoId'], where: { empleadoId: { in: empleados.map((e) => e.id) }, estatus: 'FALTA', fecha: { gte: inicio, lte: fin } }, _count: true,
    });
    const faltasDe = new Map(faltas.map((f) => [f.empleadoId, f._count]));

    return this.prisma.$transaction(async (tx) => {
      const folio = await siguienteFolio(tx.nomina, 'NM');
      const nomina = await tx.nomina.create({
        data: { folio, periodicidad: dto.periodicidad, sucursalId: dto.sucursalId ?? null, fechaInicio: inicio, fechaFin: fin, creadaPorId: userId },
      });
      for (const e of empleados) {
        const desde = e.fechaIngreso > inicio ? e.fechaIngreso : inicio;
        const hasta = e.fechaBaja && e.fechaBaja < fin ? e.fechaBaja : fin;
        const contratado = Math.max(0, (hasta.getTime() - desde.getTime()) / 86_400_000 + 1);
        // Las faltas fuera de los días contratados no cuentan.
        const nFaltas = Math.min(contratado, faltasDe.get(e.id) ?? 0);
        const diasPagados = contratado - nFaltas;
        const calc = calcularLinea({ salarioDiario: c(e.salarioDiario), dias: diasPagados, bono: 0, otrasDeducciones: 0 }, prm, tarifa);
        await tx.nominaLinea.create({
          data: {
            nominaId: nomina.id, empleadoId: e.id, diasPagados, faltas: nFaltas, salarioDiario: e.salarioDiario,
            sueldo: p(calc.sueldo), isr: p(calc.isr), subsidio: p(calc.subsidio), imss: p(calc.imss), neto: p(calc.neto), costoPatronal: p(calc.costoPatronal),
          },
        });
      }
      await this.totales(tx, nomina.id);
      return nomina;
    }).then((n) => this.nomina(n.id, tenantId));
  }

  /** Recalcula una línea del borrador después de cambiar su bono o sus otras deducciones. */
  async ajustarLinea(nominaId: number, lineaId: number, dto: AjustarLineaDto, tenantId: Tenant) {
    const nomina = await this.nomina(nominaId, tenantId);
    if (nomina.estatus !== 'BORRADOR') throw new BadRequestException('Sólo se ajusta una nómina en borrador');
    const linea = nomina.lineas.find((l) => l.id === lineaId);
    if (!linea) throw new NotFoundException('Línea no encontrada');
    const { prm, tarifa } = await this.cargarCalculo();
    const calc = calcularLinea(
      { salarioDiario: c(linea.salarioDiario), dias: Number(linea.diasPagados), bono: c(dto.bono), otrasDeducciones: c(dto.otrasDeducciones) },
      prm, tarifa,
    );
    if (calc.neto < 0) throw new BadRequestException(`Las deducciones de ${linea.empleado.nombre} pasan de lo que gana en el periodo`);
    await this.prisma.$transaction(async (tx) => {
      await tx.nominaLinea.update({
        where: { id: lineaId },
        data: {
          bono: dto.bono, otrasDeducciones: dto.otrasDeducciones, sueldo: p(calc.sueldo), isr: p(calc.isr), subsidio: p(calc.subsidio),
          imss: p(calc.imss), neto: p(calc.neto), costoPatronal: p(calc.costoPatronal),
        },
      });
      await this.totales(tx, nominaId);
    });
    return this.nomina(nominaId, tenantId);
  }

  /**
   * La marca pagada. Por transferencia con cuenta elegida, el retiro queda en Bancos; sin
   * cuenta, queda en "por registrar". La póliza la genera Contabilidad.
   */
  async pagar(id: number, dto: PagarNominaDto, userId: number, tenantId: Tenant) {
    const nomina = await this.nomina(id, tenantId);
    if (nomina.estatus !== 'BORRADOR') throw new BadRequestException('La nómina ya está pagada o cancelada');
    if (c(nomina.neto) <= 0) throw new BadRequestException('La nómina no tiene nada que pagar');
    const fechaPago = dto.fechaPago || hoy();
    if (fechaPago < diaDeColumna(nomina.fechaInicio)) throw new BadRequestException('La fecha de pago es anterior al periodo');
    if (dto.cuentaBancariaId && dto.metodoPago === 'EFECTIVO') throw new BadRequestException('En efectivo no sale de una cuenta de banco');
    let banco: { id: number; nombre: string } | null = null;
    if (dto.cuentaBancariaId) {
      const cuenta = await this.prisma.cuentaBancaria.findUnique({ where: { id: dto.cuentaBancariaId } });
      const alcance = await this.tenantScope.getSucursalIdsForTenant(tenantId);
      if (!cuenta || !cuenta.activa || (alcance && (cuenta.sucursalId == null || !alcance.includes(cuenta.sucursalId)))) {
        throw new BadRequestException('La cuenta bancaria no existe o está dada de baja');
      }
      banco = cuenta;
    }
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.nomina.updateMany({
        where: { id, estatus: 'BORRADOR' },
        data: { estatus: 'PAGADA', fechaPago: aColumna(fechaPago), metodoPago: dto.metodoPago, cuentaBancariaId: banco?.id ?? null, pagadaPorId: userId },
      });
      if (n.count !== 1) throw new BadRequestException('La nómina ya está pagada o cancelada');
      if (banco) {
        await tx.movimientoBancario.create({
          data: {
            cuentaBancariaId: banco.id, fecha: aColumna(fechaPago), tipo: 'RETIRO', monto: nomina.neto,
            descripcion: `Nómina ${nomina.folio}`, usuarioId: userId,
            origenes: { create: [{ origenTipo: 'NOMINA', origenId: id, monto: nomina.neto }] },
          },
        });
      }
    });
    return this.nomina(id, tenantId);
  }

  async cancelar(id: number, tenantId: Tenant) {
    const nomina = await this.nomina(id, tenantId);
    if (nomina.estatus !== 'BORRADOR') throw new BadRequestException('Sólo se cancela una nómina en borrador');
    await this.prisma.nomina.update({ where: { id }, data: { estatus: 'CANCELADA', canceladaAt: new Date() } });
    return this.nomina(id, tenantId);
  }

  private async totales(tx: Tx, nominaId: number) {
    const lineas = await tx.nominaLinea.findMany({ where: { nominaId } });
    const suma = (f: (l: (typeof lineas)[number]) => number) => lineas.reduce((s, l) => s + f(l), 0);
    const percepciones = suma((l) => c(l.sueldo) + c(l.bono));
    const deducciones = suma((l) => c(l.isr) - c(l.subsidio) + c(l.imss) + c(l.otrasDeducciones));
    await tx.nomina.update({
      where: { id: nominaId },
      data: { percepciones: p(percepciones), deducciones: p(deducciones), neto: p(percepciones - deducciones), costoPatronal: p(suma((l) => c(l.costoPatronal))) },
    });
  }
}
