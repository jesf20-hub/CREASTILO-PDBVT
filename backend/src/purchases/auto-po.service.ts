import { Injectable, Logger } from '@nestjs/common';
import { ordenarProveedores } from '../common/utils/proveedor-preferido';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AutoPoService {
  private readonly logger = new Logger(AutoPoService.name);

  constructor(private prisma: PrismaService) {}

  async generarOrdenesAutomaticas(sucursalId: number, almacenId: number, usuarioId: number) {
    const bajoStock = await this.prisma.inventario.findMany({
      where: {
        almacenId,
        existenciaActual: {
          lte: this.prisma.inventario.fields.puntoReorden,
          gt: 0,
        },
        // Un paquete no tiene existencia propia: se compran sus componentes
        producto: { esCompuesto: false },
      },
      include: {
        producto: {
          include: {
            proveedores: { include: { proveedor: true } },
          },
        },
      },
    });

    const resultados: any[] = [];

    const porProveedor: Record<number, { proveedor: any; items: any[] }> = {};
    for (const inv of bajoStock) {
      const [pp] = ordenarProveedores(
        inv.producto.proveedores
          .filter((l) => l.activo && l.proveedor.estatus === 'ACTIVO')
          .map((l) => ({ ...l, costoPropio: Number(l.ultimoCosto) })),
      );
      if (!pp) continue;
      const provId = pp.proveedorId;
      if (!porProveedor[provId]) porProveedor[provId] = { proveedor: pp.proveedor, items: [] };
      const cantidadFaltante = Math.max(1, Number(inv.puntoReorden || 10) - Number(inv.existenciaActual));
      porProveedor[provId].items.push({
        productoId: inv.productoId,
        descripcion: inv.producto.descripcionCorta,
        cantidad: Math.ceil(cantidadFaltante),
        costoUnitario: pp.costoPropio || Number(inv.producto.precioCompra || 0),
      });
    }

    for (const [provId, grupo] of Object.entries(porProveedor)) {
      const subtotal = grupo.items.reduce((s, i) => s + i.cantidad * i.costoUnitario, 0);
      const iva = subtotal * 0.16;
      const total = subtotal + iva;

      const oc = await this.prisma.ordenCompra.create({
        data: {
          folio: await this.generateFolio('OC'),
          sucursalId,
          proveedorId: +provId,
          almacenDestinoId: almacenId,
          creadoPor: usuarioId,
          estatus: 'BORRADOR',
          subtotal: Math.round(subtotal * 100) / 100,
          iva: Math.round(iva * 100) / 100,
          total: Math.round(total * 100) / 100,
          fechaOrden: new Date(),
          detalles: {
            create: grupo.items.map((i) => ({
              productoId: i.productoId,
              cantidadOrdenada: i.cantidad,
              costoUnitario: i.costoUnitario,
              iva: 16,
              subtotal: i.cantidad * i.costoUnitario,
              total: i.cantidad * i.costoUnitario * 1.16,
            })),
          },
        },
      });
      resultados.push({ folio: oc.folio, proveedor: grupo.proveedor.razonSocial, items: grupo.items.length });
    }

    return {
      ordenesGeneradas: resultados.length,
      resultados,
      mensaje: `${resultados.length} OC generadas de ${bajoStock.length} productos bajo reorden`,
    };
  }

  private async generateFolio(prefijo: string): Promise<string> {
    const anio = new Date().getFullYear().toString();
    const mes = (new Date().getMonth() + 1).toString().padStart(2, '0');
    const last = await (this.prisma.ordenCompra as any).findFirst({
      where: { folio: { startsWith: `${prefijo}-${anio}${mes}-` } },
      orderBy: { id: 'desc' },
    });

    let consecutivo = 1;
    if (last) {
      const parts = (last as any).folio.split('-');
      consecutivo = parseInt(parts[2], 10) + 1;
    }

    return `${prefijo}-${anio}${mes}-${consecutivo.toString().padStart(6, '0')}`;
  }
}
