import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PreciosService } from '../precios/precios.service';

@Injectable()
export class PriceService {
  constructor(private prisma: PrismaService, private precios: PreciosService) {}

  async updatePricesMasivo(data: {
    tipo: 'PORCENTAJE' | 'FIJO';
    valor: number;
    campo: 'precioMenudeo' | 'precioMayoreo' | 'precioCompra' | 'precioDistribuidor';
    categoriaId?: number;
    proveedorId?: number;
    productoIds?: number[];
    accion: 'AUMENTAR' | 'DISMINUIR' | 'ESTABLECER';
  }, usuarioId?: number) {
    const where: any = { estatus: 'ACTIVO' };
    if (data.categoriaId) where.categoriaId = data.categoriaId;
    if (data.proveedorId) where.productosProveedor = { some: { proveedorId: data.proveedorId } };
    if (data.productoIds?.length) where.id = { in: data.productoIds };

    const productos: { id: number; [key: string]: any }[] = await this.prisma.producto.findMany({
      where,
      select: { id: true, [data.campo]: true },
    }) as any;

    if (productos.length === 0) throw new BadRequestException('No hay productos que coincidan');

    let actualizados = 0;
    for (const p of productos) {
      const current = Number(p[data.campo] || 0);
      let nuevo: number;
      if (data.tipo === 'PORCENTAJE') {
        const factor = data.valor / 100;
        if (data.accion === 'AUMENTAR') nuevo = current * (1 + factor);
        else if (data.accion === 'DISMINUIR') nuevo = current * (1 - factor);
        else nuevo = data.valor;
      } else {
        if (data.accion === 'AUMENTAR') nuevo = current + data.valor;
        else if (data.accion === 'DISMINUIR') nuevo = Math.max(0, current - data.valor);
        else nuevo = data.valor;
      }
      const valor = Math.round(nuevo * 100) / 100;
      await this.prisma.producto.update({
        where: { id: p.id },
        data: { [data.campo]: valor },
      });
      await this.precios.registrarCambiosProducto(this.prisma, p.id, { [data.campo]: current }, { [data.campo]: valor }, usuarioId, 'Cambio masivo');
      actualizados++;
    }
    return { actualizados, mensaje: `${actualizados} productos actualizados` };
  }
}
