import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCuentaDto, CreatePeriodoDto, CreatePolizaDto, UpdateCuentaDto } from './dto/contable.dto';
import { PolizaEngineService } from './poliza-engine.service';
import { ContabilidadSatService } from './contabilidad-sat.service';
import { ROLES_CONTABLES } from '../../prisma/catalogo-contable';

@Injectable()
export class ContableService {
  constructor(
    private prisma: PrismaService,
    private engine: PolizaEngineService,
    private sat: ContabilidadSatService,
  ) {}

  // ==================== CATALOGO DE CUENTAS ====================

  async getCuentas(query: { tipo?: string; search?: string; todas?: string } = {}) {
    const where: any = query.todas === 'true' ? {} : { activo: true };
    if (query.tipo) where.tipo = query.tipo;
    if (query.search) {
      where.OR = [
        { codigo: { contains: query.search, mode: 'insensitive' } },
        { nombre: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    return this.prisma.cuentaContable.findMany({
      where,
      orderBy: { codigo: 'asc' },
      include: { padre: { select: { codigo: true, nombre: true } } },
    });
  }

  async getCuenta(id: number) {
    const cuenta = await this.prisma.cuentaContable.findUnique({ where: { id } });
    if (!cuenta) throw new NotFoundException('Cuenta no encontrada');
    return cuenta;
  }

  async createCuenta(dto: CreateCuentaDto & { codigoSat?: string }) {
    const existe = await this.prisma.cuentaContable.findUnique({ where: { codigo: dto.codigo } });
    if (existe) throw new BadRequestException(`Ya existe la cuenta ${dto.codigo}`);
    if (dto.cuentaPadreId) {
      const padre = await this.getCuenta(dto.cuentaPadreId);
      if (padre.esDetalle) throw new BadRequestException(`La cuenta ${padre.codigo} lleva movimientos: no puede tener subcuentas`);
    }
    return this.prisma.cuentaContable.create({ data: { ...dto, codigoSat: dto.codigoSat || null } as any });
  }

  /** Nombre, código SAT, saldo de apertura y activa; el código y la naturaleza no cambian. */
  async updateCuenta(id: number, dto: UpdateCuentaDto) {
    await this.getCuenta(id);
    const data: any = { ...dto };
    if (dto.codigoSat !== undefined) data.codigoSat = dto.codigoSat || null;
    if (dto.activo === false) await this.validarBaja(id);
    return this.prisma.cuentaContable.update({ where: { id }, data });
  }

  /** Sin movimientos se borra; con movimientos sólo se da de baja (queda en las pólizas). */
  async deleteCuenta(id: number) {
    await this.getCuenta(id);
    await this.validarBaja(id);
    const usada = await this.prisma.movimientoPoliza.count({ where: { cuentaId: id } });
    const presupuestos = await this.prisma.presupuestoLinea.count({ where: { cuentaId: id } });
    if (usada || presupuestos) {
      await this.prisma.cuentaContable.update({ where: { id }, data: { activo: false } });
      return { borrada: false, mensaje: 'La cuenta tiene movimientos: se dio de baja' };
    }
    await this.prisma.saldoCuenta.deleteMany({ where: { cuentaId: id } });
    await this.prisma.cuentaContable.delete({ where: { id } });
    return { borrada: true, mensaje: 'Cuenta borrada' };
  }

  private async validarBaja(id: number) {
    const hijas = await this.prisma.cuentaContable.count({ where: { cuentaPadreId: id, activo: true } });
    if (hijas) throw new BadRequestException('La cuenta tiene subcuentas activas');
    const rol = await this.prisma.cuentaRol.findFirst({ where: { cuentaId: id } });
    if (rol) throw new BadRequestException(`La cuenta se usa en las pólizas automáticas como ${ROLES_CONTABLES[rol.rol]?.descripcion ?? rol.rol}`);
    const banco = await this.prisma.cuentaBancaria.count({ where: { cuentaContableId: id, activa: true } });
    if (banco) throw new BadRequestException('La cuenta está asignada a una cuenta bancaria');
  }

  async getCuentasTree() {
    const cuentas = await this.prisma.cuentaContable.findMany({
      where: { activo: true },
      orderBy: { codigo: 'asc' },
    });
    return this.buildTree(cuentas, null);
  }

  private buildTree(items: any[], parentId: number | null): any[] {
    return items
      .filter((i) => i.cuentaPadreId === parentId)
      .map((i) => ({ ...i, hijos: this.buildTree(items, i.id) }));
  }

  // ==================== CUENTAS AUTOMÁTICAS ====================

  async getRoles() {
    const asignados = await this.prisma.cuentaRol.findMany({ include: { cuenta: { select: { id: true, codigo: true, nombre: true, esDetalle: true } } } });
    const porRol = new Map(asignados.map((a) => [a.rol, a.cuenta]));
    return Object.entries(ROLES_CONTABLES).map(([rol, r]) => ({ rol, descripcion: r.descripcion, cuenta: porRol.get(rol) ?? null }));
  }

  async asignarRol(rol: string, cuentaId: number) {
    if (!ROLES_CONTABLES[rol]) throw new BadRequestException('Cuenta automática no válida');
    const cuenta = await this.getCuenta(cuentaId);
    if (!cuenta.activo) throw new BadRequestException('La cuenta está dada de baja');
    if (!cuenta.esDetalle) throw new BadRequestException('Elige una subcuenta de detalle: las cuentas de grupo no llevan movimientos');
    return this.prisma.cuentaRol.upsert({ where: { rol }, update: { cuentaId }, create: { rol, cuentaId } });
  }

  // ==================== PERIODOS CONTABLES ====================

  async getPeriodos() {
    return this.prisma.periodoContable.findMany({
      orderBy: [{ ejercicio: 'desc' }, { mes: 'desc' }],
      include: { _count: { select: { polizas: true } } },
    });
  }

  async createPeriodo(dto: CreatePeriodoDto) {
    return this.prisma.periodoContable.create({ data: dto as any });
  }

  async closePeriodo(id: number) {
    const periodo = await this.prisma.periodoContable.findUnique({ where: { id } });
    if (!periodo) throw new NotFoundException('Periodo no encontrado');
    if (periodo.estatus === 'CERRADO') throw new BadRequestException('El periodo ya esta cerrado');

    // Saldos del periodo con la misma regla de la balanza (saldo inicial incluido).
    // El rango sale de ejercicio/mes: los periodos viejos guardan fechaFin = día 1 del mes siguiente.
    const { desde, hasta } = this.sat.mesARango(periodo.ejercicio, periodo.mes);
    const filas = await this.sat.balanza(desde, hasta);
    return this.prisma.$transaction(async (tx) => {
      for (const f of filas) {
        const data = { saldoInicial: f.saldoInicial, debe: f.debe, haber: f.haber, saldoFinal: f.saldoFinal };
        await tx.saldoCuenta.upsert({
          where: { cuentaId_periodoId: { cuentaId: f.cuentaId, periodoId: id } },
          create: { cuentaId: f.cuentaId, periodoId: id, ...data },
          update: data,
        });
      }
      return tx.periodoContable.update({ where: { id }, data: { estatus: 'CERRADO' } });
    });
  }

  // ==================== TIPOS DE POLIZA ====================

  async getTiposPoliza() {
    return this.prisma.tipoPoliza.findMany({ orderBy: { codigo: 'asc' } });
  }

  // ==================== POLIZAS ====================

  async getPolizas(query: any) {
    const { periodoId, tipoPolizaId, origen } = query;
    const page = Number(query.page) || 1;
    const limit = Math.min(Number(query.limit) || 20, 200);
    const where: any = {};
    if (periodoId) where.periodoId = +periodoId;
    if (tipoPolizaId) where.tipoPolizaId = +tipoPolizaId;
    if (origen === 'MANUAL') where.origenTipo = null;
    else if (origen) where.origenTipo = origen;
    const q = typeof query.search === 'string' ? query.search.trim().slice(0, 100) : '';
    if (q) where.OR = [{ folio: { contains: q, mode: 'insensitive' } }, { concepto: { contains: q, mode: 'insensitive' } }];

    const [data, total] = await Promise.all([
      this.prisma.poliza.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ fecha: 'desc' }, { folio: 'desc' }],
        include: {
          tipoPoliza: { select: { nombre: true } },
          periodo: { select: { nombre: true } },
          usuario: { select: { nombre: true, apellidos: true } },
          _count: { select: { movimientos: true } },
        },
      }),
      this.prisma.poliza.count({ where }),
    ]);
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async getPoliza(id: number) {
    const poliza = await this.prisma.poliza.findUnique({
      where: { id },
      include: {
        tipoPoliza: true,
        periodo: true,
        usuario: { select: { id: true, nombre: true, apellidos: true } },
        movimientos: {
          include: { cuenta: { select: { id: true, codigo: true, nombre: true, tipo: true, naturaleza: true } } },
        },
      },
    });
    if (!poliza) throw new NotFoundException('Poliza no encontrada');
    return poliza;
  }

  /** Póliza capturada a mano: misma validación y folio que las automáticas. */
  async createPoliza(dto: CreatePolizaDto, userId: number) {
    const tipo = await this.prisma.tipoPoliza.findUnique({ where: { id: dto.tipoPolizaId } });
    if (!tipo) throw new NotFoundException('Tipo de poliza no encontrado');
    const fecha = String(dto.fecha).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new BadRequestException('Fecha no válida');

    const ids = [...new Set(dto.movimientos.map((m) => m.cuentaId))];
    const cuentas = await this.prisma.cuentaContable.findMany({ where: { id: { in: ids } } });
    for (const id of ids) {
      const cta = cuentas.find((x) => x.id === id);
      if (!cta) throw new BadRequestException(`La cuenta ${id} no existe`);
      if (!cta.activo) throw new BadRequestException(`La cuenta ${cta.codigo} está dada de baja`);
      if (!cta.esDetalle) throw new BadRequestException(`La cuenta ${cta.codigo} es de grupo: usa una subcuenta`);
    }

    const poliza = await this.prisma.$transaction((tx) =>
      this.engine.registrar(tx, {
        tipo: tipo.codigo,
        fecha,
        concepto: dto.concepto,
        sucursalId: dto.sucursalId,
        usuarioId: userId,
        lineas: dto.movimientos.map((m) => ({ cuentaId: m.cuentaId, debe: m.debe, haber: m.haber, descripcion: m.descripcion })),
      }),
    );
    return this.getPoliza(poliza!.id);
  }

  async cancelPoliza(id: number, userId: number, motivo?: string) {
    return this.prisma.$transaction((tx) => this.engine.anular(tx, id, userId, motivo));
  }

  // ==================== BALANZA ====================

  async getBalanzaComprobacion(periodoId: number) {
    const periodo = await this.prisma.periodoContable.findUnique({ where: { id: periodoId } });
    if (!periodo) throw new NotFoundException('Periodo no encontrado');
    const { desde, hasta } = this.sat.mesARango(periodo.ejercicio, periodo.mes);
    const filas = await this.sat.balanza(desde, hasta);
    const t = this.sat.totales(filas);
    return {
      periodo: periodo.nombre,
      // `saldo` se conserva para las pantallas que ya lo usan: es el saldo final.
      cuentas: filas.map((f) => ({ ...f, saldo: f.saldoFinal })),
      totalDebe: t.totalDebe,
      totalHaber: t.totalHaber,
      balanceado: t.balanceado,
    };
  }
}
