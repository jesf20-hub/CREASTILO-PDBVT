import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class CommissionsService {
  constructor(private prisma: PrismaService) {}

  async getConfig(vendedorId?: number) {
    const where: any = { activo: true };
    if (vendedorId) where.vendedorId = vendedorId;
    return this.prisma.comisionesConfig.findMany({
      where,
      include: { vendedor: { select: { id: true, nombre: true, apellidos: true } } },
    });
  }

  async saveConfig(data: {
    vendedorId: number; tipoCalculo: string; porcentajeComision: number;
    aplicaCategoriaId?: number; aplicaProductoId?: number;
    metaMensual?: number; bonoMeta?: number;
  }) {
    return this.prisma.comisionesConfig.create({
      data: {
        vendedorId: data.vendedorId,
        tipoCalculo: data.tipoCalculo,
        porcentajeComision: data.porcentajeComision,
        aplicaCategoriaId: data.aplicaCategoriaId,
        aplicaProductoId: data.aplicaProductoId,
        metaMensual: data.metaMensual || 0,
        bonoMeta: data.bonoMeta || 0,
        vigenciaDesde: new Date(),
      },
    });
  }

  async updateConfig(id: number, data: any) {
    return this.prisma.comisionesConfig.update({
      where: { id },
      data: {
        tipoCalculo: data.tipoCalculo,
        porcentajeComision: data.porcentajeComision,
        aplicaCategoriaId: data.aplicaCategoriaId,
        aplicaProductoId: data.aplicaProductoId,
        metaMensual: data.metaMensual,
        bonoMeta: data.bonoMeta,
        activo: data.activo,
      },
    });
  }

  async removeConfig(id: number) {
    return this.prisma.comisionesConfig.delete({ where: { id } });
  }

  async calculateCommissions(fechaInicio: string, fechaFin: string) {
    const ventas = await this.prisma.venta.findMany({
      where: {
        estatus: 'COMPLETADA',
        createdAt: { gte: new Date(fechaInicio), lte: new Date(fechaFin + 'T23:59:59.999Z') },
      },
      include: {
        detalles: true,
        vendedor: true,
      },
    });

    const configs = await this.prisma.comisionesConfig.findMany({ where: { activo: true } });
    const results: any[] = [];

    for (const venta of ventas) {
      const vendedorId = venta.usuarioId;
      const configsVendedor = configs.filter((c) => c.vendedorId === vendedorId);

      if (configsVendedor.length === 0) continue;

      const utilidad = venta.detalles.reduce((s, d) => s + Number(d.utilidad || 0), 0);

      for (const cfg of configsVendedor) {
        let base = 0;
        if (cfg.tipoCalculo === 'PORCENTAJE_VENTA') base = Number(venta.total);
        else if (cfg.tipoCalculo === 'PORCENTAJE_UTILIDAD') base = utilidad;
        else if (cfg.tipoCalculo === 'MONTO_FIJO') base = Number(cfg.valorConfig);

        if (cfg.montoMinimoVenta && Number(venta.total) < Number(cfg.montoMinimoVenta)) continue;
        if (cfg.aplicaCategoriaId) {
          // Antes: `.some(async ...)` — el callback async siempre devuelve una Promise
          // (truthy), así que `.some()` regresaba true con solo tener un detalle, sin
          // esperar el resultado real. El filtro por categoría nunca excluía nada.
          const productos = await this.prisma.producto.findMany({
            where: { id: { in: venta.detalles.map((d) => d.productoId) } },
            select: { id: true, categoriaId: true },
          });
          const categoriaPorProducto = new Map(productos.map((p) => [p.id, p.categoriaId]));
          const hasCategory = venta.detalles.some(
            (d) => categoriaPorProducto.get(d.productoId) === cfg.aplicaCategoriaId,
          );
          if (!hasCategory) continue;
        }

        const comision = base * (Number(cfg.porcentajeComision) / 100);

        const exists = await this.prisma.comisionCalculada.findFirst({
          where: { ventaId: venta.id, vendedorId },
        });

        if (!exists) {
          await this.prisma.comisionCalculada.create({
            data: {
              ventaId: venta.id,
              vendedorId,
              ventaTotal: venta.total,
              utilidadVenta: utilidad,
              baseCalculo: base,
              porcentajeAplicado: cfg.porcentajeComision,
              montoComision: Math.round(comision * 100) / 100,
            },
          });
          results.push({ ventaId: venta.id, vendedorId, comision });
        }
      }
    }

    return { calculadas: results.length, message: `${results.length} comisiones calculadas` };
  }

  async getPending() {
    return this.prisma.comisionCalculada.findMany({
      where: { estatus: 'PENDIENTE' },
      include: {
        venta: { select: { folio: true, total: true, createdAt: true } },
        vendedor: { select: { id: true, nombre: true, apellidos: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async payCommission(id: number, userId: number) {
    const com = await this.prisma.comisionCalculada.findUnique({ where: { id } });
    if (!com) throw new NotFoundException('Comisión no encontrada');
    return this.prisma.comisionCalculada.update({
      where: { id },
      data: { estatus: 'PAGADA', fechaPago: new Date() },
    });
  }

  async payBatch(vendedorId: number, userId: number) {
    const result = await this.prisma.comisionCalculada.updateMany({
      where: { vendedorId, estatus: 'PENDIENTE' },
      data: { estatus: 'PAGADA', fechaPago: new Date() },
    });
    return { updated: result.count };
  }
}
