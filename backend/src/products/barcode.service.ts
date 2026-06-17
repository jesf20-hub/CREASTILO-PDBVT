import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class BarcodeService {
  constructor(private prisma: PrismaService) {}

  async generateLabel(productoId: number, copies: number = 1) {
    const p = await this.prisma.producto.findUnique({
      where: { id: productoId },
      include: { categoria: true, marca: true },
    });
    if (!p) throw new NotFoundException('Producto no encontrado');
    return {
      codigo: p.codigoInterno,
      barcode: p.codigoBarras || p.codigoInterno,
      descripcion: p.descripcionCorta,
      precio: Number(p.precioMenudeo),
      marca: p.marca?.nombre,
      copias: copies,
    };
  }
}
