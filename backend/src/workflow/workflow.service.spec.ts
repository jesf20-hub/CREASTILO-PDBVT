import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { WorkflowService } from './workflow.service';
import { PrismaService } from '../prisma/prisma.service';

describe('WorkflowService — createWorkflow', () => {
  let service: WorkflowService;
  const mockPrisma = {
    workflow: { findFirst: jest.fn(), create: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [WorkflowService, { provide: PrismaService, useValue: mockPrisma }],
    }).compile();
    service = module.get<WorkflowService>(WorkflowService);
  });

  it('rechaza un workflow sin nombre', async () => {
    await expect(service.createWorkflow({ nombre: '', descripcion: '', pasos: [{ orden: 1, nombre: 'x', tipoAccion: 'y' }] }))
      .rejects.toThrow(BadRequestException);
  });

  it('rechaza un workflow sin pasos', async () => {
    await expect(service.createWorkflow({ nombre: 'Test', descripcion: '', pasos: [] }))
      .rejects.toThrow('al menos un paso');
  });

  it('rechaza un nombre duplicado', async () => {
    mockPrisma.workflow.findFirst.mockResolvedValue({ id: 1, nombre: 'Compra' });

    await expect(
      service.createWorkflow({ nombre: 'Compra', descripcion: '', pasos: [{ orden: 1, nombre: 'x', tipoAccion: 'y' }] }),
    ).rejects.toThrow('Ya existe un workflow');
  });

  it('crea el workflow con los pasos ordenados', async () => {
    mockPrisma.workflow.findFirst.mockResolvedValue(null);
    mockPrisma.workflow.create.mockResolvedValue({
      id: 5, nombre: 'Devolución', pasos: [{ orden: 1, nombre: 'Solicitud' }, { orden: 2, nombre: 'Aprobación' }],
    });

    const result = await service.createWorkflow({
      nombre: 'Devolución',
      descripcion: 'Flujo de aprobación de devoluciones',
      pasos: [
        { orden: 2, nombre: 'Aprobación', tipoAccion: 'APROBAR' },
        { orden: 1, nombre: 'Solicitud', tipoAccion: 'INICIAR' },
      ],
    });

    expect(result.nombre).toBe('Devolución');
    expect(mockPrisma.workflow.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          pasos: { create: [
            expect.objectContaining({ orden: 1, nombre: 'Solicitud' }),
            expect.objectContaining({ orden: 2, nombre: 'Aprobación' }),
          ] },
        }),
      }),
    );
  });

  describe('setWorkflowActivo', () => {
    it('rechaza si el workflow no existe', async () => {
      mockPrisma.workflow.findUnique.mockResolvedValue(null);
      await expect(service.setWorkflowActivo(99, false)).rejects.toThrow(NotFoundException);
    });

    it('actualiza el estatus activo', async () => {
      mockPrisma.workflow.findUnique.mockResolvedValue({ id: 1 });
      mockPrisma.workflow.update.mockResolvedValue({ id: 1, activo: false });

      const result = await service.setWorkflowActivo(1, false);

      expect(result.activo).toBe(false);
      expect(mockPrisma.workflow.update).toHaveBeenCalledWith({ where: { id: 1 }, data: { activo: false } });
    });
  });
});
