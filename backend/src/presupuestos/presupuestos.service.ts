import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PresupuestosService {
  constructor(private prisma: PrismaService) {}

  async getCentrosCosto() {
    return this.prisma.centroCosto.findMany({ where: { activo: true }, orderBy: { codigo: 'asc' } });
  }

  async createCentroCosto(data: any) {
    return this.prisma.centroCosto.create({ data });
  }

  async getPresupuestos(ejercicio?: number) {
    return this.prisma.presupuesto.findMany({
      where: ejercicio ? { ejercicio } : undefined,
      orderBy: [{ ejercicio: 'desc' }, { mes: 'desc' }],
      include: { centroCosto: { select: { nombre: true } }, responsable: { select: { nombre: true } }, _count: { select: { lineas: true } } },
    });
  }

  async getPresupuesto(id: number) {
    const p = await this.prisma.presupuesto.findUnique({
      where: { id },
      include: { centroCosto: true, responsable: { select: { nombre: true, apellidos: true } }, lineas: { include: { cuenta: { select: { codigo: true, nombre: true } } } } },
    });
    if (!p) throw new NotFoundException('Presupuesto no encontrado');
    return p;
  }

  async createPresupuesto(data: any) {
    return this.prisma.presupuesto.create({
      data: {
        centroCostoId: data.centroCostoId,
        nombre: data.nombre,
        ejercicio: data.ejercicio,
        mes: data.mes,
        responsableId: data.responsableId,
        lineas: { create: data.lineas.map((l: any) => ({ cuentaId: l.cuentaId, nombre: l.nombre, tipo: l.tipo || 'GASTO', montoPresupuesto: l.montoPresupuesto })) },
      },
      include: { lineas: true },
    });
  }

  async compararPresupuesto(id: number) {
    const presupuesto = await this.getPresupuesto(id);
    const lineasConReal: any[] = [];

    for (const linea of presupuesto.lineas) {
      const movs = await this.prisma.movimientoPoliza.findMany({
        where: {
          cuentaId: linea.cuentaId,
          poliza: {
            periodo: { ejercicio: presupuesto.ejercicio, mes: presupuesto.mes },
            estatus: 'APLICADA',
          },
        },
      });

      const ejecutado = movs.reduce((s, m) => s + Number(m.debe) - Number(m.haber), 0);
      lineasConReal.push({
        ...linea,
        montoEjecutado: Math.abs(ejecutado),
        variacion: Number(linea.montoPresupuesto) - Math.abs(ejecutado),
        porcentajeAvance: Number(linea.montoPresupuesto) > 0 ? (Math.abs(ejecutado) / Number(linea.montoPresupuesto)) * 100 : 0,
      });
    }

    await this.prisma.presupuesto.update({ where: { id }, data: { totalEjecutado: lineasConReal.reduce((s, l) => s + l.montoEjecutado, 0) } });

    return {
      presupuesto: { id: presupuesto.id, nombre: presupuesto.nombre, centroCosto: presupuesto.centroCosto, periodo: `${presupuesto.mes}/${presupuesto.ejercicio}` },
      lineas: lineasConReal,
      totalPresupuestado: lineasConReal.reduce((s, l) => s + Number(l.montoPresupuesto), 0),
      totalEjecutado: lineasConReal.reduce((s, l) => s + l.montoEjecutado, 0),
      totalVariacion: lineasConReal.reduce((s, l) => s + l.variacion, 0),
    };
  }
}
