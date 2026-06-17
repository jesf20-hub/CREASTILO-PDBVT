import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class EstadoCuentaService {
  constructor(private prisma: PrismaService) {}

  async getEstadoCuenta(clienteId: number) {
    const cliente = await this.prisma.cliente.findUnique({ where: { id: clienteId } });
    if (!cliente) throw new NotFoundException('Cliente no encontrado');

    const ventas = await this.prisma.venta.findMany({
      where: { clienteId, estatus: 'COMPLETADA', tipoVenta: 'CREDITO' },
      include: { cuentasCobrar: true },
      orderBy: { createdAt: 'desc' },
    });

    const abonos = await this.prisma.cuentaCobrarAbono.findMany({
      where: { cuenta: { clienteId } },
      include: { cuenta: { include: { venta: { select: { folio: true } } } } },
      orderBy: { fechaAbono: 'desc' },
    });

    const movimientos = [
      ...ventas.map((v) => ({
        tipo: 'CARGO',
        fecha: v.createdAt,
        folio: v.folio,
        monto: Number(v.total),
        concepto: 'Venta a credito',
      })),
      ...abonos.map((a) => ({
        tipo: 'ABONO',
        fecha: a.fechaAbono,
        folio: a.cuenta?.venta?.folio || '',
        monto: Number(a.monto),
        concepto: a.observaciones || 'Abono',
      })),
    ].sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());

    const saldo = ventas.reduce((s, v) => s + Number(v.total), 0) - abonos.reduce((s, a) => s + Number(a.monto), 0);

    return {
      cliente: {
        id: cliente.id,
        codigo: cliente.codigo,
        razonSocial: cliente.razonSocial,
        nombreComercial: cliente.nombreComercial,
        rfc: cliente.rfc,
        limiteCredito: Number(cliente.limiteCredito),
        diasCredito: cliente.diasCredito,
        saldoVencido: Number(cliente.saldoVencido || 0),
      },
      movimientos,
      saldoActual: saldo,
      saldoVencido: Number(cliente.saldoVencido || 0),
      limiteCredito: Number(cliente.limiteCredito),
    };
  }
}
