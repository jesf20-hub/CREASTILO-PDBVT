import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { GuardarPaqueteDto } from './dto/paquete.dto';
import { diaDeColumna } from '../common/utils/fechas';

/**
 * Paquetes (combos): un producto que al venderse saca sus componentes del inventario por
 * PEPS. El paquete no tiene existencia propia; su precio es el del producto (Fase 4, ADR-014).
 */
@Injectable()
export class PaqueteService {
  constructor(private readonly prisma: PrismaService) {}

  async obtener(productoId: number) {
    const p = await this.prisma.producto.findUnique({
      where: { id: productoId },
      select: {
        id: true, descripcionCorta: true, esCompuesto: true, precioMenudeo: true,
        paqueteDesde: true, paqueteHasta: true, paqueteMaxPorVenta: true,
        componentes: {
          orderBy: { id: 'asc' },
          select: {
            id: true, cantidad: true,
            productoComponente: {
              select: { id: true, codigoInterno: true, descripcionCorta: true, precioCompra: true, precioMenudeo: true, esCompuesto: true },
            },
          },
        },
      },
    });
    if (!p) throw new NotFoundException('Producto no encontrado');
    const costo = p.componentes.reduce((s, c) => s + Number(c.cantidad) * Number(c.productoComponente.precioCompra ?? 0), 0);
    const sueltos = p.componentes.reduce((s, c) => s + Number(c.cantidad) * Number(c.productoComponente.precioMenudeo ?? 0), 0);
    return {
      ...p,
      paqueteDesde: p.paqueteDesde ? diaDeColumna(p.paqueteDesde) : null,
      paqueteHasta: p.paqueteHasta ? diaDeColumna(p.paqueteHasta) : null,
      costoComponentes: Math.round(costo * 100) / 100,
      precioSueltos: Math.round(sueltos * 100) / 100,
    };
  }

  /** Reemplaza los componentes. Sin componentes el producto deja de ser paquete. */
  async guardar(productoId: number, dto: GuardarPaqueteDto) {
    const p = await this.prisma.producto.findUnique({ where: { id: productoId }, select: { id: true } });
    if (!p) throw new NotFoundException('Producto no encontrado');

    const ids = dto.componentes.map((c) => c.productoId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Un producto viene repetido en el paquete');
    if (ids.includes(productoId)) throw new BadRequestException('El paquete no puede llevarse a sí mismo');
    if (dto.desde && dto.hasta && dto.desde.slice(0, 10) > dto.hasta.slice(0, 10)) {
      throw new BadRequestException('La fecha de inicio es posterior a la de fin');
    }

    const comps = await this.prisma.producto.findMany({
      where: { id: { in: ids } },
      select: { id: true, descripcionCorta: true, esCompuesto: true, unidadMedidaId: true },
    });
    if (comps.length !== ids.length) throw new BadRequestException('Algún producto del paquete no existe');
    const anidado = comps.find((c) => c.esCompuesto);
    if (anidado) throw new BadRequestException(`"${anidado.descripcionCorta}" es un paquete: no puede ir dentro de otro`);
    if (ids.length) {
      const usado = await this.prisma.productoComponente.findFirst({
        where: { productoComponenteId: productoId },
        select: { productoPadre: { select: { descripcionCorta: true } } },
      });
      if (usado) {
        throw new BadRequestException(`Este producto va dentro del paquete "${usado.productoPadre.descripcionCorta}": no puede ser paquete`);
      }
    }
    const unidad = new Map(comps.map((c) => [c.id, c.unidadMedidaId]));
    const fecha = (d?: string | null) => (d ? new Date(d.slice(0, 10) + 'T00:00:00Z') : null);

    await this.prisma.$transaction([
      this.prisma.productoComponente.deleteMany({ where: { productoPadreId: productoId } }),
      this.prisma.productoComponente.createMany({
        data: dto.componentes.map((c) => ({
          productoPadreId: productoId, productoComponenteId: c.productoId,
          cantidad: c.cantidad, unidadMedidaId: unidad.get(c.productoId)!,
        })),
      }),
      this.prisma.producto.update({
        where: { id: productoId },
        data: {
          esCompuesto: ids.length > 0,
          paqueteDesde: fecha(dto.desde), paqueteHasta: fecha(dto.hasta),
          paqueteMaxPorVenta: dto.maxPorVenta ?? null,
        },
      }),
    ]);
    return this.obtener(productoId);
  }
}
