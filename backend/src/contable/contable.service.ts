import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCuentaDto, CreatePeriodoDto, CreatePolizaDto } from './dto/contable.dto';

@Injectable()
export class ContableService {
  constructor(private prisma: PrismaService) {}

  // ==================== CATALOGO DE CUENTAS ====================

  async getCuentas(tipo?: string) {
    const where: any = { activo: true };
    if (tipo) where.tipo = tipo;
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

  async createCuenta(dto: CreateCuentaDto) {
    return this.prisma.cuentaContable.create({ data: dto as any });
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

    const movimientos = await this.prisma.movimientoPoliza.findMany({
      where: { poliza: { periodoId: id, estatus: 'APLICADA' } },
      include: { cuenta: true },
    });

    for (const m of movimientos) {
      await this.prisma.saldoCuenta.upsert({
        where: { cuentaId_periodoId: { cuentaId: m.cuentaId, periodoId: id } },
        create: {
          cuentaId: m.cuentaId,
          periodoId: id,
          saldoInicial: 0,
          debe: m.debe,
          haber: m.haber,
          saldoFinal: m.cuenta.naturaleza === 'DEUDORA'
            ? Number(m.debe) - Number(m.haber)
            : Number(m.haber) - Number(m.debe),
        },
        update: {
          debe: { increment: m.debe },
          haber: { increment: m.haber },
        },
      });
    }

    return this.prisma.periodoContable.update({
      where: { id },
      data: { estatus: 'CERRADO' },
    });
  }

  // ==================== TIPOS DE POLIZA ====================

  async getTiposPoliza() {
    return this.prisma.tipoPoliza.findMany({ orderBy: { codigo: 'asc' } });
  }

  // ==================== POLIZAS ====================

  async getPolizas(query: any) {
    const { periodoId, tipoPolizaId, page = 1, limit = 20 } = query;
    const where: any = {};
    if (periodoId) where.periodoId = +periodoId;
    if (tipoPolizaId) where.tipoPolizaId = +tipoPolizaId;

    const [data, total] = await Promise.all([
      this.prisma.poliza.findMany({
        where,
        skip: (+page - 1) * +limit,
        take: +limit,
        orderBy: { fecha: 'desc' },
        include: {
          tipoPoliza: { select: { nombre: true } },
          periodo: { select: { nombre: true } },
          usuario: { select: { nombre: true, apellidos: true } },
          _count: { select: { movimientos: true } },
        },
      }),
      this.prisma.poliza.count({ where }),
    ]);
    return { data, total, page, limit, totalPages: Math.ceil(total / +limit) };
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

  async createPoliza(dto: CreatePolizaDto, userId: number) {
    if (!dto.movimientos || dto.movimientos.length < 2) {
      throw new BadRequestException('La poliza debe tener al menos 2 movimientos');
    }

    const totalDebe = dto.movimientos.reduce((s, m) => s + (m.debe || 0), 0);
    const totalHaber = dto.movimientos.reduce((s, m) => s + (m.haber || 0), 0);

    if (Math.abs(totalDebe - totalHaber) > 0.01) {
      throw new BadRequestException(
        `La poliza no esta balanceada. Debe: ${totalDebe}, Haber: ${totalHaber}`,
      );
    }

    const tipo = await this.prisma.tipoPoliza.findUnique({ where: { id: dto.tipoPolizaId } });
    if (!tipo) throw new NotFoundException('Tipo de poliza no encontrado');

    const count = await this.prisma.poliza.count({
      where: { tipoPolizaId: dto.tipoPolizaId, periodoId: dto.periodoId },
    });
    const folio = `${tipo.prefijo}-${String(count + 1).padStart(4, '0')}`;

    return this.prisma.poliza.create({
      data: {
        folio,
        fecha: new Date(dto.fecha),
        concepto: dto.concepto,
        tipoPolizaId: dto.tipoPolizaId,
        periodoId: dto.periodoId,
        usuarioId: userId,
        sucursalId: dto.sucursalId,
        estatus: 'APLICADA',
        totalDebe,
        totalHaber,
        movimientos: {
          create: dto.movimientos.map((m) => ({
            cuentaId: m.cuentaId,
            descripcion: m.descripcion,
            debe: m.debe || 0,
            haber: m.haber || 0,
          })),
        },
      },
      include: { movimientos: true, tipoPoliza: true, periodo: true },
    });
  }

  async cancelPoliza(id: number) {
    const poliza = await this.prisma.poliza.findUnique({ where: { id } });
    if (!poliza) throw new NotFoundException('Poliza no encontrada');
    return this.prisma.poliza.update({
      where: { id },
      data: { estatus: 'CANCELADA' },
    });
  }

  // ==================== BALANZA ====================

  async getBalanzaComprobacion(periodoId: number) {
    const periodo = await this.prisma.periodoContable.findUnique({ where: { id: periodoId } });
    if (!periodo) throw new NotFoundException('Periodo no encontrado');

    const polizas = await this.prisma.poliza.findMany({
      where: { periodoId, estatus: 'APLICADA' },
      include: {
        movimientos: { include: { cuenta: true } },
      },
    });

    const cuentas: Record<number, { cuenta: any; debe: number; haber: number }> = {};

    for (const p of polizas) {
      for (const m of p.movimientos) {
        if (!cuentas[m.cuentaId]) {
          cuentas[m.cuentaId] = {
            cuenta: m.cuenta,
            debe: 0,
            haber: 0,
          };
        }
        cuentas[m.cuentaId].debe += Number(m.debe);
        cuentas[m.cuentaId].haber += Number(m.haber);
      }
    }

    let totalDebe = 0;
    let totalHaber = 0;
    const result = Object.values(cuentas).map((c) => {
      const saldo = c.cuenta.naturaleza === 'DEUDORA'
        ? c.debe - c.haber
        : c.haber - c.debe;
      totalDebe += c.debe;
      totalHaber += c.haber;
      return {
        cuentaId: c.cuenta.id,
        codigo: c.cuenta.codigo,
        nombre: c.cuenta.nombre,
        tipo: c.cuenta.tipo,
        naturaleza: c.cuenta.naturaleza,
        debe: c.debe,
        haber: c.haber,
        saldo,
      };
    });

    return {
      periodo: periodo.nombre,
      cuentas: result,
      totalDebe,
      totalHaber,
      balanceado: Math.abs(totalDebe - totalHaber) < 0.01,
    };
  }
}
