import { BadRequestException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';

/** Permiso que deja autorizar operaciones (y tener PIN de supervisor). */
export const PERMISO_AUTORIZAR = 'autorizaciones.approve';

export type AccionAutorizable = 'CANCELAR_VENTA' | 'BAJO_MARGEN' | 'CREDITO_EXCEDIDO' | 'RETIRO_CAJA' | 'ABRIR_CAJON';

/**
 * La operación necesita el PIN de un supervisor. El frontend reconoce
 * `codigo: AUTORIZACION_REQUERIDA`, pide el PIN y reintenta con `pinSupervisor`.
 */
export class AutorizacionRequeridaException extends HttpException {
  constructor(accion: AccionAutorizable, message: string, detalle?: unknown) {
    super({ message, codigo: 'AUTORIZACION_REQUERIDA', accion, detalle }, HttpStatus.CONFLICT);
  }
}

type Db = Pick<PrismaService, 'usuario' | 'autorizacion'>;

const MAX_INTENTOS = 5;
const BLOQUEO_MS = 60_000;

/**
 * PIN de supervisor, igual que en el CRM (SupervisorService):
 * - Quien tiene `autorizaciones.approve` se autoriza solo, sin PIN.
 * - Los demás necesitan el PIN de alguien con ese permiso.
 * - 5 PIN fallidos seguidos bloquean al cajero 1 minuto.
 * - Cada autorización queda en la tabla `autorizaciones`.
 */
@Injectable()
export class SupervisorService {
  private intentos = new Map<number, { fallidos: number; hasta: number }>();

  constructor(private prisma: PrismaService) {}

  async puedeAutorizar(usuarioId: number, db: Db = this.prisma): Promise<boolean> {
    const n = await db.usuario.count({
      where: {
        id: usuarioId,
        estatus: 'ACTIVO',
        roles: { some: { rol: { permisos: { some: { permiso: { nombre: PERMISO_AUTORIZAR } } } } } },
      },
    });
    return n > 0;
  }

  async asignarPin(usuarioId: number, pin: string | null): Promise<void> {
    if (pin === null || pin === '') {
      await this.prisma.usuario.update({ where: { id: usuarioId }, data: { pinSupervisor: null } });
      return;
    }
    if (!/^\d{4,6}$/.test(pin)) throw new BadRequestException('El PIN debe ser de 4 a 6 números.');
    if (!(await this.puedeAutorizar(usuarioId))) {
      throw new BadRequestException('Solo quien puede autorizar operaciones tiene PIN de supervisor.');
    }
    // Dos supervisores con el mismo PIN harían imposible saber quién autorizó.
    for (const otro of await this.usuariosConPin()) {
      if (otro.id !== usuarioId && (await bcrypt.compare(pin, otro.pinSupervisor!))) {
        throw new BadRequestException('Ese PIN ya lo usa otra persona; elige otro.');
      }
    }
    await this.prisma.usuario.update({
      where: { id: usuarioId },
      data: { pinSupervisor: await bcrypt.hash(pin, 10) },
    });
  }

  /**
   * Devuelve el id de quien autoriza. Si el solicitante puede autorizar, es él
   * mismo. Si no hay PIN, lanza AutorizacionRequeridaException para que el
   * frontend lo pida.
   */
  async aprobador(
    solicitanteId: number,
    pin: string | undefined | null,
    accion: AccionAutorizable,
    mensaje: string,
    detalle?: unknown,
  ): Promise<number> {
    if (await this.puedeAutorizar(solicitanteId)) return solicitanteId;

    const estado = this.intentos.get(solicitanteId);
    if (estado && estado.hasta > Date.now()) {
      const seg = Math.ceil((estado.hasta - Date.now()) / 1000);
      throw new HttpException(`Demasiados intentos de PIN; espera ${seg} segundos.`, HttpStatus.TOO_MANY_REQUESTS);
    }

    if (!pin) throw new AutorizacionRequeridaException(accion, mensaje, detalle);

    for (const candidato of await this.usuariosConPin()) {
      if ((await bcrypt.compare(String(pin), candidato.pinSupervisor!)) && (await this.puedeAutorizar(candidato.id))) {
        this.intentos.delete(solicitanteId);
        return candidato.id;
      }
    }

    // Si ya pasó un bloqueo anterior, la cuenta empieza de nuevo.
    const bloqueoVencido = estado !== undefined && estado.hasta > 0 && estado.hasta <= Date.now();
    const fallidos = (estado && !bloqueoVencido ? estado.fallidos : 0) + 1;
    this.intentos.set(solicitanteId, { fallidos, hasta: fallidos >= MAX_INTENTOS ? Date.now() + BLOQUEO_MS : 0 });
    throw new HttpException('PIN incorrecto, o esa persona no puede autorizar.', HttpStatus.FORBIDDEN);
  }

  /** Registra la autorización. Pasa `tx` para que quede en la misma transacción que la operación. */
  async registrar(
    data: {
      accion: AccionAutorizable;
      solicitadoPorId: number;
      autorizadoPorId: number;
      sucursalId?: number | null;
      monto?: number | null;
      referenciaTipo?: string;
      referenciaId?: number;
      detalle?: string;
    },
    db: Db = this.prisma,
  ) {
    return db.autorizacion.create({ data });
  }

  private usuariosConPin() {
    return this.prisma.usuario.findMany({
      where: { pinSupervisor: { not: null }, estatus: 'ACTIVO' },
      select: { id: true, pinSupervisor: true },
    });
  }
}
