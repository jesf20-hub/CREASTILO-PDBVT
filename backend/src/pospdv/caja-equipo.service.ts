import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SupervisorService } from '../common/services/supervisor.service';
import { PreciosService } from '../precios/precios.service';
import { AbrirCajonDto, ConfigEquipoDto } from './caja-equipo.dto';
import { DIGITOS_PLU, MODOS_ETIQUETA, ModoEtiqueta, candidatosPlu, kilosDeEtiqueta, leerEtiqueta } from './etiqueta-bascula';

const SELECT_PRODUCTO = {
  id: true, codigoInterno: true, codigoBarras: true, descripcionCorta: true,
  precioMenudeo: true, precioMayoreo: true, iva: true, esCompuesto: true, ventaPorPeso: true,
} as const;

/**
 * Equipo de la caja (Fase 4, ADR-014): lo que la caja necesita saber del servidor para
 * la báscula, las etiquetas y el cajón. La impresora, el puerto de la báscula y el cajón
 * son de cada PC y viven en la app de escritorio, no aquí.
 */
@Injectable()
export class CajaEquipoService {
  constructor(
    private prisma: PrismaService,
    private supervisor: SupervisorService,
    private precios: PreciosService,
  ) {}

  async config() {
    const c = await this.prisma.configuracionGeneral.findFirst({
      select: { etiquetaBasculaModo: true, etiquetaBasculaPlu: true, abrirCajonEfectivo: true },
    });
    return {
      etiquetaBasculaModo: (c?.etiquetaBasculaModo ?? 'NO') as ModoEtiqueta,
      etiquetaBasculaPlu: c?.etiquetaBasculaPlu ?? 5,
      abrirCajonEfectivo: c?.abrirCajonEfectivo ?? false,
    };
  }

  async guardarConfig(dto: ConfigEquipoDto) {
    let c = await this.prisma.configuracionGeneral.findFirst();
    if (!c) c = await this.prisma.configuracionGeneral.create({ data: { empresaNombre: '', empresaRfc: '' } });
    await this.prisma.configuracionGeneral.update({
      where: { id: c.id },
      data: {
        etiquetaBasculaModo: dto.etiquetaBasculaModo,
        etiquetaBasculaPlu: dto.etiquetaBasculaPlu,
        abrirCajonEfectivo: dto.abrirCajonEfectivo,
      },
    });
    return this.config();
  }

  /**
   * Lo que la caja hace con un código escaneado: si es etiqueta de báscula, el producto y
   * los kilos; si no, el producto por código de barras o código interno. `modo` y `plu`
   * sirven para probar una etiqueta antes de guardar la configuración.
   */
  async leerCodigo(codigo: string, q: { clienteId?: number; modo?: string; plu?: number }) {
    const cfg = await this.config();
    const modo = (MODOS_ETIQUETA as string[]).includes(q.modo ?? '') ? (q.modo as ModoEtiqueta) : cfg.etiquetaBasculaModo;
    const plu = DIGITOS_PLU.includes(Number(q.plu)) ? Number(q.plu) : cfg.etiquetaBasculaPlu;
    const limpio = String(codigo ?? '').trim();

    const etiqueta = leerEtiqueta(limpio, modo, plu);
    if (etiqueta) {
      const cand = candidatosPlu(etiqueta.plu);
      const encontrados = await this.prisma.producto.findMany({
        where: { estatus: 'ACTIVO', OR: [{ codigoInterno: { in: cand } }, { codigoBarras: { in: cand } }] },
        select: SELECT_PRODUCTO,
      });
      const producto = encontrados.find((p) => p.codigoInterno === etiqueta.plu) ?? encontrados[0];
      if (!producto) throw new NotFoundException(`La etiqueta es del producto ${etiqueta.plu}, que no existe o no está activo`);
      let precioKilo = Number(producto.precioMenudeo);
      if (etiqueta.modo === 'PRECIO' && q.clienteId) {
        const [r] = await this.precios.resolver({ clienteId: q.clienteId, items: [{ productoId: producto.id, cantidad: 1 }] } as any);
        if (r?.precio) precioKilo = r.precio;
      }
      return { producto, cantidad: kilosDeEtiqueta(etiqueta, precioKilo), etiqueta };
    }

    const producto = await this.prisma.producto.findFirst({
      where: { estatus: 'ACTIVO', OR: [{ codigoBarras: limpio }, { codigoInterno: limpio }] },
      select: SELECT_PRODUCTO,
    });
    if (!producto) throw new NotFoundException('Código no encontrado');
    return { producto, cantidad: null, etiqueta: null };
  }

  /** Abrir el cajón sin venta: el cajero necesita el PIN de un supervisor; queda anotado. */
  async abrirCajon(userId: number, dto: AbrirCajonDto) {
    const motivo = dto.motivo?.trim() || 'Abrir cajón sin venta';
    const autorizadoPorId = await this.supervisor.aprobador(userId, dto.pinSupervisor, 'ABRIR_CAJON', 'Abrir el cajón sin venta necesita autorización');
    const a = await this.supervisor.registrar({
      accion: 'ABRIR_CAJON', solicitadoPorId: userId, autorizadoPorId, sucursalId: dto.sucursalId ?? null, detalle: motivo,
    });
    return { autorizadoPorId, autorizacionId: a.id };
  }
}
