import { BadRequestException, ForbiddenException, HttpException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { PedidosService } from '../pedidos/pedidos.service';
import { RutasService } from '../rutas/rutas.service';
import { VisitasService } from '../visitas/visitas.service';
import { PreciosService } from '../precios/precios.service';
import { diaDeNegocio, hoy } from '../common/utils/fechas';
import {
  EntregaMovilDto, NoEntregaMovilDto, OperacionMovilDto, PedidoMovilDto, TipoOperacion, VisitaMovilDto,
} from './movil.dto';

export interface ResultadoOperacion {
  uuid: string;
  /** APLICADA o RECHAZADA quedan guardadas; ERROR (falla del servidor) y EN_PROCESO se reintentan. */
  estado: 'APLICADA' | 'RECHAZADA' | 'ERROR' | 'EN_PROCESO';
  /** Ya se había recibido: se devuelve lo guardado sin aplicarla otra vez. */
  duplicada?: boolean;
  referencia?: { tipo: string; id: number; folio?: string };
  mensaje?: string;
}

/** Permiso que necesita cada tipo de operación. */
export const PERMISO_OPERACION: Record<TipoOperacion, string> = {
  PEDIDO: 'sales.create',
  ENTREGA: 'rutas.deliver',
  NO_ENTREGA: 'rutas.deliver',
  VISITA: 'visitas.create',
};

const ESTADOS_ABIERTOS = ['CARGADA', 'EN_RUTA'];

/** Valida `datos` con el DTO del tipo (como el ValidationPipe global: sin campos de más). */
export async function validarDatos<T extends object>(clase: new () => T, datos: unknown): Promise<T> {
  const obj = plainToInstance(clase, datos ?? {});
  const errores = await validate(obj as object, { whitelist: true, forbidNonWhitelisted: true });
  if (errores.length) {
    const msgs = errores.flatMap(function plano(e): string[] {
      return [...Object.values(e.constraints ?? {}), ...(e.children ?? []).flatMap(plano)];
    });
    throw new BadRequestException(msgs.join('; '));
  }
  return obj;
}

/** Mensaje legible de una excepción HTTP (la de Nest o la de autorización con PIN). */
export function mensajeDe(e: HttpException): string {
  const r = e.getResponse() as any;
  const m = typeof r === 'string' ? r : r?.message;
  if (Array.isArray(m)) return m.join('; ');
  if (r?.codigo === 'AUTORIZACION_REQUERIDA') return `${m} (necesita PIN de supervisor: hazla desde la oficina)`;
  return String(m ?? e.message);
}

@Injectable()
export class MovilService {
  private readonly log = new Logger('Movil');

  constructor(
    private prisma: PrismaService,
    private pedidos: PedidosService,
    private rutas: RutasService,
    private visitas: VisitasService,
    private precios: PreciosService,
  ) {}

  async permisos(userId: number): Promise<Set<string>> {
    const u = await this.prisma.usuario.findUnique({
      where: { id: userId },
      select: { roles: { select: { rol: { select: { estatus: true, permisos: { select: { permiso: { select: { nombre: true } } } } } } } } },
    });
    const s = new Set<string>();
    for (const ur of u?.roles ?? []) {
      if (ur.rol.estatus !== 'ACTIVO') continue;
      for (const rp of ur.rol.permisos) s.add(rp.permiso.nombre);
    }
    return s;
  }

  /**
   * Todo lo que el celular necesita para trabajar sin señal: catálogo, motivos y, según
   * el rol, las rutas del chofer o la agenda y cartera del vendedor.
   */
  async arranque(userId: number, tenantId: number | null) {
    const permisos = await this.permisos(userId);
    const usuario = await this.prisma.usuario.findUniqueOrThrow({
      where: { id: userId }, select: { id: true, username: true, nombre: true, apellidos: true, sucursalId: true },
    });
    const esChofer = permisos.has('rutas.deliver');
    const esVendedor = permisos.has('sales.create');

    const [productos, motivos] = await Promise.all([
      this.prisma.producto.findMany({
        where: { estatus: 'ACTIVO' },
        select: {
          id: true, codigoInterno: true, codigoBarras: true, descripcionCorta: true, precioMenudeo: true, precioMayoreo: true,
          iva: true, ventaPorPeso: true, esCompuesto: true, unidadMedida: { select: { abreviacion: true } },
        },
        orderBy: { descripcionCorta: 'asc' },
        take: 5000,
      }),
      this.prisma.motivo.findMany({
        where: { activo: true, tipo: { in: ['VISITA', 'NO_ENTREGA'] } },
        select: { id: true, tipo: true, descripcion: true }, orderBy: { descripcion: 'asc' },
      }),
    ]);

    let rutas: unknown[] = [];
    if (esChofer) {
      const abiertas = await this.prisma.ruta.findMany({
        where: { choferId: userId, estatus: { in: ESTADOS_ABIERTOS } }, select: { id: true }, orderBy: { fecha: 'asc' },
      });
      rutas = await Promise.all(abiertas.map((r) => this.rutas.findOne(r.id, tenantId)));
    }

    let agenda: unknown = null;
    let clientes: unknown[] = [];
    let carteraAsignada = false;
    if (esVendedor) {
      clientes = await this.visitas.cartera(userId);
      carteraAsignada = clientes.length > 0;
      // Sin cartera asignada, el vendedor puede venderle a cualquier cliente activo.
      if (!carteraAsignada) {
        clientes = await this.prisma.cliente.findMany({
          where: { estatus: 'ACTIVO' },
          select: { id: true, codigo: true, razonSocial: true, nombreComercial: true, direccion: true, colonia: true, contactoTelefono: true },
          orderBy: [{ nombreComercial: 'asc' }, { razonSocial: 'asc' }],
          take: 2000,
        });
      }
      if (permisos.has('visitas.read')) agenda = await this.visitas.agenda(userId);
    }

    return {
      generado: new Date().toISOString(),
      dia: hoy(),
      usuario,
      roles: { chofer: esChofer, vendedor: esVendedor, visitas: permisos.has('visitas.create') },
      productos: productos.map(({ unidadMedida, ...p }) => ({ ...p, unidad: unidadMedida?.abreviacion ?? null })),
      motivos,
      rutas,
      agenda,
      clientes,
      carteraAsignada,
    };
  }

  /** Aplica las operaciones en el orden en que se hicieron. Una que falla no detiene las demás. */
  async sincronizar(userId: number, tenantId: number | null, operaciones: OperacionMovilDto[]): Promise<ResultadoOperacion[]> {
    const permisos = await this.permisos(userId);
    const orden = [...operaciones].sort((a, b) => a.fecha.localeCompare(b.fecha));
    const out: ResultadoOperacion[] = [];
    for (const op of orden) out.push(await this.una(userId, tenantId, permisos, op));
    return out;
  }

  private async una(userId: number, tenantId: number | null, permisos: Set<string>, op: OperacionMovilDto): Promise<ResultadoOperacion> {
    // 1. Apartar el uuid. Si ya existe, es un reintento: se contesta lo guardado.
    try {
      await this.prisma.operacionMovil.create({
        data: { uuid: op.uuid, usuarioId: userId, tipo: op.tipo, datos: op.datos as Prisma.InputJsonValue, fechaTelefono: new Date(op.fecha) },
      });
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
      const prev = await this.prisma.operacionMovil.findUnique({ where: { uuid: op.uuid } });
      if (!prev || prev.usuarioId !== userId) return { uuid: op.uuid, estado: 'RECHAZADA', mensaje: 'Ese identificador ya lo usó otro usuario' };
      if (prev.estatus === 'EN_PROCESO') return { uuid: op.uuid, estado: 'EN_PROCESO', duplicada: true };
      return { ...((prev.resultado as any) ?? {}), uuid: op.uuid, estado: prev.estatus as any, duplicada: true };
    }

    // 2. Aplicarla.
    try {
      const permiso = PERMISO_OPERACION[op.tipo];
      if (!permisos.has(permiso)) throw new ForbiddenException(`No tienes permiso para esto (${permiso})`);
      const referencia = await this.aplicar(userId, tenantId, permisos, op);
      const r: ResultadoOperacion = { uuid: op.uuid, estado: 'APLICADA', referencia };
      await this.prisma.operacionMovil.update({
        where: { uuid: op.uuid },
        data: { estatus: 'APLICADA', resultado: r as any, referenciaTipo: referencia.tipo, referenciaId: referencia.id },
      });
      return r;
    } catch (e) {
      // Regla de negocio (4xx): queda rechazada y el teléfono deja de reintentar.
      if (e instanceof HttpException && e.getStatus() < 500) {
        const r: ResultadoOperacion = { uuid: op.uuid, estado: 'RECHAZADA', mensaje: mensajeDe(e) };
        await this.prisma.operacionMovil.update({ where: { uuid: op.uuid }, data: { estatus: 'RECHAZADA', resultado: r as any, error: r.mensaje } });
        return r;
      }
      // Falla del servidor: se suelta el uuid para que el reintento la aplique.
      this.log.error(`Operación ${op.tipo} ${op.uuid}: ${(e as Error)?.message}`);
      await this.prisma.operacionMovil.delete({ where: { uuid: op.uuid } }).catch(() => undefined);
      return { uuid: op.uuid, estado: 'ERROR', mensaje: 'Error del servidor; se reintentará' };
    }
  }

  private async aplicar(userId: number, tenantId: number | null, permisos: Set<string>, op: OperacionMovilDto) {
    switch (op.tipo) {
      case 'PEDIDO': return this.pedido(userId, await validarDatos(PedidoMovilDto, op.datos));
      case 'ENTREGA': {
        const d = await validarDatos(EntregaMovilDto, op.datos);
        await this.rutaDelChofer(d.rutaId, userId, permisos);
        const { rutaId, paradaId, ...dto } = d;
        const r: any = await this.rutas.entregar(rutaId, paradaId, dto as any, userId, tenantId);
        const venta = r?.venta ?? r;
        return { tipo: 'VENTA', id: Number(venta?.id ?? r?.ventaId ?? paradaId), folio: venta?.folio };
      }
      case 'NO_ENTREGA': {
        const d = await validarDatos(NoEntregaMovilDto, op.datos);
        await this.rutaDelChofer(d.rutaId, userId, permisos);
        const p = await this.rutas.noEntregado(d.rutaId, d.paradaId, { motivoId: d.motivoId, motivo: d.motivo }, tenantId);
        return { tipo: 'PARADA', id: p.id };
      }
      case 'VISITA': {
        const d = await validarDatos(VisitaMovilDto, op.datos);
        const v: any = await this.visitas.sinVenta({ ...d, vendedorId: userId, fecha: diaDeNegocio(new Date(op.fecha)) }, userId);
        return { tipo: 'VISITA', id: Number(v?.id) };
      }
    }
  }

  /** El chofer sólo atiende sus rutas; quien planea rutas (rutas.update) puede atender cualquiera. */
  private async rutaDelChofer(rutaId: number, userId: number, permisos: Set<string>) {
    const ruta = await this.prisma.ruta.findUnique({ where: { id: rutaId }, select: { choferId: true } });
    if (!ruta) throw new BadRequestException('La ruta ya no existe');
    if (ruta.choferId !== userId && !permisos.has('rutas.update')) throw new ForbiddenException('Esa ruta es de otro chofer');
  }

  /** Pedido del vendedor: el precio lo pone el servidor (lista del cliente), no el teléfono. */
  private async pedido(userId: number, d: PedidoMovilDto) {
    const cliente = await this.prisma.cliente.findUnique({ where: { id: d.clienteId }, select: { estatus: true } });
    if (!cliente || cliente.estatus !== 'ACTIVO') throw new BadRequestException('El cliente no existe o no está activo');
    const ids = [...new Set(d.items.map((i) => i.productoId))];
    const activos = await this.prisma.producto.count({ where: { id: { in: ids }, estatus: 'ACTIVO' } });
    if (activos !== ids.length) throw new BadRequestException('Hay productos que ya no existen o no están activos');

    const precios = await this.precios.resolver({ clienteId: d.clienteId, items: d.items } as any);
    const usuario = await this.prisma.usuario.findUnique({ where: { id: userId }, select: { sucursalId: true } });
    const sucursalId = usuario?.sucursalId ?? (await this.prisma.sucursal.findFirst({ select: { id: true }, orderBy: { id: 'asc' } }))?.id;
    if (!sucursalId) throw new BadRequestException('No hay sucursal para el pedido');

    const pedido = await this.pedidos.create({
      clienteId: d.clienteId,
      vendedorId: userId,
      sucursalId,
      fechaEntrega: d.fechaEntrega,
      observaciones: d.observaciones ? `${d.observaciones} (celular)` : 'Levantado en el celular',
      latitud: d.latitud,
      longitud: d.longitud,
      detalles: d.items.map((i, k) => ({ productoId: i.productoId, cantidad: i.cantidad, precioUnitario: precios[k]?.precio ?? 0 })),
    });
    return { tipo: 'PEDIDO', id: pedido.id, folio: pedido.folio };
  }
}
