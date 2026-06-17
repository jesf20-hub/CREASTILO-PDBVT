import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterPaymentCxpDto } from './dto/accounts-payable.dto';

@Injectable()
export class AccountsPayableService {
  constructor(private prisma: PrismaService) {}

  async findAll(query: { page?: number; limit?: number; proveedorId?: number; estatus?: string }) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (query.proveedorId) where.proveedorId = query.proveedorId;
    if (query.estatus) where.estatus = query.estatus;

    const [data, total] = await Promise.all([
      this.prisma.cuentaPagar.findMany({
        where,
        skip,
        take: limit,
        include: {
          proveedor: { select: { id: true, razonSocial: true, rfc: true } },
          facturaProveedor: { select: { folio: true, uuidCfdi: true } },
          pagos: { orderBy: { createdAt: 'desc' } },
        },
        orderBy: { fechaVencimiento: 'asc' },
      }),
      this.prisma.cuentaPagar.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async registerPayment(dto: RegisterPaymentCxpDto, userId: number) {
    return this.prisma.$transaction(async (tx) => {
      const cuenta = await tx.cuentaPagar.findUnique({ where: { id: dto.cuentaId } });
      if (!cuenta) throw new NotFoundException('Cuenta no encontrada');

      if (dto.monto > Number(cuenta.saldoPendiente)) {
        throw new BadRequestException('El pago excede el saldo pendiente');
      }

      await tx.cuentaPagarPago.create({
        data: {
          cuentaId: dto.cuentaId,
          fechaPago: new Date(),
          monto: dto.monto,
          metodoPago: dto.metodoPago as any,
          referencia: dto.referencia,
          usuarioId: userId,
          observaciones: dto.observaciones,
        },
      });

      const nuevoSaldo = Number(cuenta.saldoPendiente) - dto.monto;
      const nuevoEstatus = nuevoSaldo <= 0 ? 'PAGADA_TOTAL' : 'PAGADA_PARCIAL';

      await tx.cuentaPagar.update({
        where: { id: dto.cuentaId },
        data: { saldoPendiente: nuevoSaldo, estatus: nuevoEstatus },
      });

      return { message: 'Pago registrado', nuevoSaldo, estatus: nuevoEstatus };
    });
  }
}
