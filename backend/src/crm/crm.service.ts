import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class CrmService {
  constructor(private prisma: PrismaService) {}

  // ==================== OPORTUNIDADES (Pipeline) ====================

  async getPipeline(vendedorId?: number) {
    const where: any = {};
    if (vendedorId) where.vendedorId = vendedorId;

    const oportunidades = await this.prisma.oportunidad.findMany({
      where,
      include: {
        cliente: { select: { id: true, razonSocial: true, contactoNombre: true, contactoEmail: true } },
        vendedor: { select: { id: true, nombre: true, apellidos: true } },
        _count: { select: { actividades: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const etapas = ['PROSPECTO', 'CONTACTO_INICIAL', 'PROPUESTA_ENVIADA', 'NEGOCIACION', 'CERRADA_GANADA', 'CERRADA_PERDIDA'];

    const pipeline = etapas.map((etapa) => ({
      etapa,
      oportunidades: oportunidades.filter((o) => o.etapa === etapa),
      total: oportunidades.filter((o) => o.etapa === etapa).length,
      valor: oportunidades.filter((o) => o.etapa === etapa).reduce((s, o) => s + Number(o.valorEstimado), 0),
    }));

    const totalValor = pipeline.reduce((s, p) => s + p.valor, 0);
    const totalGanadas = pipeline.find((p) => p.etapa === 'CERRADA_GANADA')?.total || 0;

    return {
      pipeline,
      totalOportunidades: oportunidades.length,
      totalValor,
      tasaConversion: oportunidades.length > 0 ? Math.round((totalGanadas / oportunidades.length) * 100) : 0,
    };
  }

  async getOportunidades(query: { etapa?: string; vendedorId?: number; clienteId?: number; page?: number; limit?: number }) {
    const where: any = {};
    if (query.etapa) where.etapa = query.etapa;
    if (query.vendedorId) where.vendedorId = +query.vendedorId;
    if (query.clienteId) where.clienteId = +query.clienteId;

    const [data, total] = await Promise.all([
      this.prisma.oportunidad.findMany({
        where, skip: ((query.page || 1) - 1) * (query.limit || 20), take: query.limit || 20,
        orderBy: { updatedAt: 'desc' },
        include: {
          cliente: { select: { razonSocial: true } },
          vendedor: { select: { nombre: true, apellidos: true } },
        },
      }),
      this.prisma.oportunidad.count({ where }),
    ]);
    return { data, total, page: query.page || 1 };
  }

  async getOportunidad(id: number) {
    const o = await this.prisma.oportunidad.findUnique({
      where: { id },
      include: {
        cliente: true,
        vendedor: { select: { id: true, nombre: true, apellidos: true } },
        actividades: { orderBy: { fecha: 'desc' }, include: { usuario: { select: { nombre: true } } } },
      },
    });
    if (!o) throw new NotFoundException('Oportunidad no encontrada');
    return o;
  }

  async createOportunidad(data: any) {
    return this.prisma.oportunidad.create({
      data: {
        clienteId: data.clienteId,
        vendedorId: data.vendedorId,
        nombre: data.nombre,
        descripcion: data.descripcion,
        valorEstimado: data.valorEstimado || 0,
        probabilidadCierre: data.probabilidadCierre || 10,
        fechaCierreEsperada: data.fechaCierreEsperada ? new Date(data.fechaCierreEsperada) : null,
      },
    });
  }

  async moverEtapa(id: number, etapa: string, motivoPerdida?: string) {
    const o = await this.prisma.oportunidad.findUnique({ where: { id } });
    if (!o) throw new NotFoundException('Oportunidad no encontrada');

    const updateData: any = { etapa: etapa as any };

    if (etapa === 'CERRADA_GANADA' || etapa === 'CERRADA_PERDIDA') {
      updateData.fechaCierreReal = new Date();
      if (etapa === 'CERRADA_GANADA') updateData.probabilidadCierre = 100;
      if (etapa === 'CERRADA_PERDIDA') updateData.probabilidadCierre = 0;
      if (motivoPerdida) updateData.motivoPerdida = motivoPerdida;
    }

    const probabilidadMap: Record<string, number> = {
      PROSPECTO: 10, CONTACTO_INICIAL: 25, PROPUESTA_ENVIADA: 50, NEGOCIACION: 75, CERRADA_GANADA: 100, CERRADA_PERDIDA: 0,
    };
    updateData.probabilidadCierre = updateData.probabilidadCierre ?? probabilidadMap[etapa];

    return this.prisma.oportunidad.update({ where: { id }, data: updateData });
  }

  // ==================== ACTIVIDADES ====================

  async getActividades(query: { clienteId?: number; oportunidadId?: number; usuarioId?: number; page?: number; limit?: number }) {
    const where: any = {};
    if (query.clienteId) where.clienteId = +query.clienteId;
    if (query.oportunidadId) where.oportunidadId = +query.oportunidadId;
    if (query.usuarioId) where.usuarioId = +query.usuarioId;

    const [data, total] = await Promise.all([
      this.prisma.actividad.findMany({
        where, skip: ((query.page || 1) - 1) * (query.limit || 50), take: query.limit || 50,
        orderBy: { fecha: 'desc' },
        include: {
          cliente: { select: { razonSocial: true } },
          usuario: { select: { nombre: true, apellidos: true } },
          oportunidad: { select: { nombre: true, etapa: true } },
        },
      }),
      this.prisma.actividad.count({ where }),
    ]);
    return { data, total, page: query.page || 1 };
  }

  async createActividad(data: any) {
    return this.prisma.actividad.create({
      data: {
        oportunidadId: data.oportunidadId,
        clienteId: data.clienteId,
        usuarioId: data.usuarioId,
        tipo: data.tipo || 'NOTA',
        asunto: data.asunto,
        descripcion: data.descripcion,
        duracionMinutos: data.duracionMinutos,
      },
    });
  }

  // ==================== RECORDATORIOS ====================

  async getRecordatorios(usuarioId: number) {
    return this.prisma.recordatorio.findMany({
      where: { usuarioId, estatus: 'ACTIVO', fechaRecordatorio: { gte: new Date() } },
      orderBy: { fechaRecordatorio: 'asc' },
    });
  }

  async getRecordatoriosPendientes() {
    return this.prisma.recordatorio.findMany({
      where: { estatus: 'ACTIVO', fechaRecordatorio: { lte: new Date() } },
      include: { usuario: { select: { nombre: true } } },
      orderBy: { fechaRecordatorio: 'asc' },
    });
  }

  async createRecordatorio(data: any) {
    return this.prisma.recordatorio.create({
      data: {
        usuarioId: data.usuarioId,
        entidadTipo: data.entidadTipo || 'CLIENTE',
        entidadId: data.entidadId,
        mensaje: data.mensaje,
        fechaRecordatorio: new Date(data.fechaRecordatorio),
      },
    });
  }

  async completarRecordatorio(id: number) {
    return this.prisma.recordatorio.update({ where: { id }, data: { estatus: 'INACTIVO' } });
  }

  // ==================== DASHBOARD CRM ====================

  async crmDashboard(usuarioId?: number) {
    const whereOp = usuarioId ? { vendedorId: usuarioId } : {};

    const [totalOportunidades, totalActivos, ganadas, actividadesHoy, recordatoriosHoy] = await Promise.all([
      this.prisma.oportunidad.count({ where: whereOp }),
      this.prisma.oportunidad.count({ where: { ...whereOp, etapa: { notIn: ['CERRADA_GANADA', 'CERRADA_PERDIDA'] } } }),
      this.prisma.oportunidad.count({ where: { ...whereOp, etapa: 'CERRADA_GANADA' } }),
      this.prisma.actividad.count({
        where: { ...(usuarioId ? { usuarioId } : {}), fecha: { gte: new Date(new Date().setHours(0, 0, 0, 0)) } },
      }),
      this.prisma.recordatorio.count({
        where: {
          ...(usuarioId ? { usuarioId } : {}),
          estatus: 'ACTIVO',
          fechaRecordatorio: { lte: new Date(new Date().setHours(23, 59, 59, 999)) },
        },
      }),
    ]);

    return { totalOportunidades, activas: totalActivos, ganadas, actividadesHoy, recordatoriosHoy };
  }
}
