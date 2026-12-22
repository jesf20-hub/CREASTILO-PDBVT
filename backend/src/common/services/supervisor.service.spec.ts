import * as bcrypt from 'bcrypt';
import { HttpStatus } from '@nestjs/common';
import { AutorizacionRequeridaException, SupervisorService } from './supervisor.service';

/**
 * PIN de supervisor (Fase 1, ADR-011). Mismas reglas que el SupervisorService del CRM:
 * quien puede autorizar no necesita PIN; los demás sí; 5 fallos bloquean 1 minuto.
 */
describe('SupervisorService', () => {
  const CAJERO = 10;
  const SUPERVISOR = 20;
  let pinHash: string;
  let prisma: any;
  let service: SupervisorService;

  beforeAll(async () => {
    pinHash = await bcrypt.hash('4321', 4);
  });

  beforeEach(() => {
    prisma = {
      usuario: {
        // Solo SUPERVISOR tiene el permiso autorizaciones.approve.
        count: jest.fn(async ({ where }) => (where.id === SUPERVISOR ? 1 : 0)),
        findMany: jest.fn(async () => [{ id: SUPERVISOR, pinSupervisor: pinHash }]),
        update: jest.fn(),
      },
      autorizacion: { create: jest.fn() },
    };
    service = new SupervisorService(prisma);
  });

  it('quien puede autorizar se autoriza solo, sin PIN', async () => {
    await expect(service.aprobador(SUPERVISOR, undefined, 'RETIRO_CAJA', 'x')).resolves.toBe(SUPERVISOR);
  });

  it('sin PIN pide autorización con el código que reconoce el frontend', async () => {
    const err = await service.aprobador(CAJERO, undefined, 'CANCELAR_VENTA', 'Cancelar necesita PIN').catch((e) => e);
    expect(err).toBeInstanceOf(AutorizacionRequeridaException);
    expect(err.getStatus()).toBe(HttpStatus.CONFLICT);
    expect(err.getResponse()).toMatchObject({ codigo: 'AUTORIZACION_REQUERIDA', accion: 'CANCELAR_VENTA' });
  });

  it('con el PIN correcto devuelve al supervisor', async () => {
    await expect(service.aprobador(CAJERO, '4321', 'RETIRO_CAJA', 'x')).resolves.toBe(SUPERVISOR);
  });

  it('un PIN incorrecto responde 403', async () => {
    const err = await service.aprobador(CAJERO, '0000', 'RETIRO_CAJA', 'x').catch((e) => e);
    expect(err.getStatus()).toBe(HttpStatus.FORBIDDEN);
  });

  it('5 PIN incorrectos bloquean al cajero, aunque después ponga el bueno', async () => {
    for (let i = 0; i < 5; i++) await service.aprobador(CAJERO, '0000', 'RETIRO_CAJA', 'x').catch(() => undefined);
    const err = await service.aprobador(CAJERO, '4321', 'RETIRO_CAJA', 'x').catch((e) => e);
    expect(err.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
  });

  it('no acepta el PIN de alguien que ya no puede autorizar', async () => {
    prisma.usuario.count.mockResolvedValue(0);
    const err = await service.aprobador(CAJERO, '4321', 'RETIRO_CAJA', 'x').catch((e) => e);
    expect(err.getStatus()).toBe(HttpStatus.FORBIDDEN);
  });

  describe('asignarPin', () => {
    it('rechaza PIN que no sean 4 a 6 números', async () => {
      await expect(service.asignarPin(SUPERVISOR, '12a4')).rejects.toThrow('4 a 6 números');
      await expect(service.asignarPin(SUPERVISOR, '123')).rejects.toThrow('4 a 6 números');
    });

    it('solo quien puede autorizar tiene PIN', async () => {
      await expect(service.asignarPin(CAJERO, '1234')).rejects.toThrow('Solo quien puede autorizar');
    });

    it('no deja repetir el PIN de otra persona', async () => {
      prisma.usuario.findMany.mockResolvedValue([{ id: 99, pinSupervisor: pinHash }]);
      await expect(service.asignarPin(SUPERVISOR, '4321')).rejects.toThrow('ya lo usa otra persona');
    });

    it('guarda el PIN cifrado, nunca en claro', async () => {
      prisma.usuario.findMany.mockResolvedValue([]);
      await service.asignarPin(SUPERVISOR, '9876');
      const guardado = prisma.usuario.update.mock.calls[0][0].data.pinSupervisor;
      expect(guardado).not.toBe('9876');
      expect(await bcrypt.compare('9876', guardado)).toBe(true);
    });

    it('vacío quita el PIN', async () => {
      await service.asignarPin(SUPERVISOR, '');
      expect(prisma.usuario.update).toHaveBeenCalledWith({ where: { id: SUPERVISOR }, data: { pinSupervisor: null } });
    });
  });
});
