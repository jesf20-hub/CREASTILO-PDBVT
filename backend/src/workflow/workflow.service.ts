import { Injectable, Logger, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

interface CreateWorkflowPasoDto {
  orden: number;
  nombre: string;
  tipoAccion: string;
  config?: string;
  aprobadorId?: number;
}

interface CreateWorkflowDto {
  nombre: string;
  descripcion: string;
  pasos: CreateWorkflowPasoDto[];
}

@Injectable()
export class WorkflowService {
  private readonly logger = new Logger(WorkflowService.name);

  constructor(private prisma: PrismaService) {}

  async seedCompraWorkflow() {
    const existing = await this.prisma.workflow.findFirst({
      where: { nombre: 'Compra' },
    });

    if (existing) {
      this.logger.log('Workflow "Compra" ya existe, omitiendo seed');
      return existing;
    }

    const workflow = await this.prisma.workflow.create({
      data: {
        nombre: 'Compra',
        descripcion: 'Flujo de aprobacion de ordenes de compra',
        pasos: {
          create: [
            { orden: 1, nombre: 'BORRADOR', tipoAccion: 'INICIAR' },
            { orden: 2, nombre: 'PENDIENTE_APROBACION', tipoAccion: 'REVISAR' },
            { orden: 3, nombre: 'APROBADA', tipoAccion: 'APROBAR' },
            { orden: 4, nombre: 'OC_CREADA', tipoAccion: 'EJECUTAR' },
          ],
        },
      },
      include: { pasos: { orderBy: { orden: 'asc' } } },
    });

    this.logger.log(`Workflow "${workflow.nombre}" creado con ${workflow.pasos.length} pasos`);
    return workflow;
  }

  async getInstances(skip = 0, take = 20) {
    const [data, total] = await Promise.all([
      this.prisma.workflowInstancia.findMany({
        skip,
        take,
        include: {
          workflow: true,
          pasoActual: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.workflowInstancia.count(),
    ]);

    return { data, total, page: Math.floor(skip / take) + 1, totalPages: Math.ceil(total / take) };
  }

  async getInstanceById(id: number) {
    return this.prisma.workflowInstancia.findUnique({
      where: { id },
      include: {
        workflow: { include: { pasos: { orderBy: { orden: 'asc' } } } },
        pasoActual: true,
      },
    });
  }

  async createInstance(workflowId: number, entidadTipo: string, entidadId: number) {
    const workflow = await this.prisma.workflow.findUnique({
      where: { id: workflowId },
      include: { pasos: { orderBy: { orden: 'asc' }, take: 1 } },
    });

    if (!workflow) throw new BadRequestException('Workflow no encontrado');
    if (!workflow.activo) throw new BadRequestException('Workflow inactivo');

    const primerPaso = workflow.pasos[0];
    if (!primerPaso) throw new BadRequestException('Workflow sin pasos definidos');

    const instance = await this.prisma.workflowInstancia.create({
      data: {
        workflowId,
        pasoActualId: primerPaso.id,
        entidadTipo,
        entidadId,
        estatus: 'EN_PROCESO',
      },
      include: {
        workflow: true,
        pasoActual: true,
      },
    });

    this.logger.log(`Instancia de workflow creada: #${instance.id} "${workflow.nombre}" -> ${primerPaso.nombre}`);
    return instance;
  }

  async executeStep(instanciaId: number, accion?: string) {
    const instancia = await this.prisma.workflowInstancia.findUnique({
      where: { id: instanciaId },
      include: {
        workflow: { include: { pasos: { orderBy: { orden: 'asc' } } } },
        pasoActual: true,
      },
    });

    if (!instancia) throw new BadRequestException('Instancia no encontrada');
    if (instancia.estatus !== 'EN_PROCESO') throw new BadRequestException(`Instancia en estatus "${instancia.estatus}", no se puede ejecutar`);

    const pasos = instancia.workflow.pasos;
    const idxActual = pasos.findIndex((p) => p.id === instancia.pasoActualId);
    if (idxActual === -1) throw new BadRequestException('Paso actual no encontrado en workflow');

    const pasoActual = pasos[idxActual];
    if (accion && pasoActual.tipoAccion !== accion) {
      this.logger.warn(`Accion "${accion}" no coincide con tipoAccion "${pasoActual.tipoAccion}" del paso actual`);
    }

    const siguientePaso = pasos[idxActual + 1];

    if (!siguientePaso) {
      const completed = await this.prisma.workflowInstancia.update({
        where: { id: instanciaId },
        data: { estatus: 'COMPLETADO' },
        include: { workflow: true, pasoActual: true },
      });

      this.logger.log(`Workflow completado: #${instanciaId} "${instancia.workflow.nombre}" -> paso final "${pasoActual.nombre}"`);
      return { ...completed, mensaje: 'Workflow completado exitosamente' };
    }

    const advanced = await this.prisma.workflowInstancia.update({
      where: { id: instanciaId },
      data: { pasoActualId: siguientePaso.id },
      include: { workflow: true, pasoActual: true },
    });

    this.logger.log(`Workflow avanzado: #${instanciaId} "${instancia.workflow.nombre}" -> "${siguientePaso.nombre}"`);
    return {
      ...advanced,
      pasoAnterior: pasoActual.nombre,
      pasoNuevo: siguientePaso.nombre,
      mensaje: `Avanzado de "${pasoActual.nombre}" a "${siguientePaso.nombre}"`,
    };
  }

  async cancelInstance(instanciaId: number) {
    const instancia = await this.prisma.workflowInstancia.update({
      where: { id: instanciaId },
      data: { estatus: 'CANCELADO' },
      include: { workflow: true, pasoActual: true },
    });

    this.logger.log(`Workflow cancelado: #${instanciaId} "${instancia.workflow.nombre}"`);
    return instancia;
  }

  async getWorkflows() {
    return this.prisma.workflow.findMany({
      where: { activo: true },
      include: { pasos: { orderBy: { orden: 'asc' } } },
    });
  }

  // Antes el motor solo tenía el workflow "Compra" sembrado al arranque — no había
  // forma de definir uno nuevo desde el admin sin tocar código.
  async createWorkflow(dto: CreateWorkflowDto) {
    if (!dto.nombre?.trim()) throw new BadRequestException('El nombre del workflow es requerido');
    if (!dto.pasos || dto.pasos.length === 0) throw new BadRequestException('El workflow necesita al menos un paso');

    const existing = await this.prisma.workflow.findFirst({ where: { nombre: dto.nombre } });
    if (existing) throw new BadRequestException(`Ya existe un workflow llamado "${dto.nombre}"`);

    const pasosOrdenados = [...dto.pasos].sort((a, b) => a.orden - b.orden);

    const workflow = await this.prisma.workflow.create({
      data: {
        nombre: dto.nombre,
        descripcion: dto.descripcion || '',
        pasos: {
          create: pasosOrdenados.map((p) => ({
            orden: p.orden,
            nombre: p.nombre,
            tipoAccion: p.tipoAccion,
            config: p.config,
            aprobadorId: p.aprobadorId,
          })),
        },
      },
      include: { pasos: { orderBy: { orden: 'asc' } } },
    });

    this.logger.log(`Workflow "${workflow.nombre}" creado con ${workflow.pasos.length} pasos (manual)`);
    return workflow;
  }

  async setWorkflowActivo(id: number, activo: boolean) {
    const workflow = await this.prisma.workflow.findUnique({ where: { id } });
    if (!workflow) throw new NotFoundException('Workflow no encontrado');
    return this.prisma.workflow.update({ where: { id }, data: { activo } });
  }
}
