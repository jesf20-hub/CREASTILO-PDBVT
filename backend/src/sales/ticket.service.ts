import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class TicketService {
  constructor(private prisma: PrismaService) {}

  async generateTicket(ventaId: number, formato: 'thermal' | 'html' = 'thermal') {
    const venta = await this.prisma.venta.findUnique({
      where: { id: ventaId },
      include: {
        detalles: { include: { producto: true } },
        cliente: true,
        pagos: true,
        vendedor: { select: { nombre: true, apellidos: true } },
        sucursal: true,
        cfdiComplemento: { select: { uuid: true }, take: 1, orderBy: { id: 'desc' } },
      },
    });
    if (!venta) throw new NotFoundException('Venta no encontrada');

    const config = await this.prisma.configuracionGeneral.findFirst();

    if (formato === 'thermal') {
      return this.generateThermalTicket(venta, config);
    }
    return this.generateHtmlTicket(venta, config);
  }

  private generateThermalTicket(venta: any, config: any): string {
    const empresa = config?.empresaNombre || 'ERP Abarrotes';
    const sucursal = venta.sucursal?.nombre || 'Matriz';
    const width = 42;
    const center = (text: string) => text.padStart(Math.floor((width + text.length) / 2)).padEnd(width);

    const lines: string[] = [];
    lines.push(center(empresa));
    lines.push(center(sucursal));
    if (config?.empresaDireccion) lines.push(center(config.empresaDireccion));
    if (config?.empresaTelefono) lines.push(center(`Tel: ${config.empresaTelefono}`));
    if (config?.empresaRfc) lines.push(center(`RFC: ${config.empresaRfc}`));
    lines.push('='.repeat(width));

    lines.push(`Folio: ${venta.folio}`);
    lines.push(`Fecha: ${new Date(venta.createdAt).toLocaleString('es-MX')}`);
    lines.push(`Vendedor: ${venta.vendedor?.nombre || 'Sistema'} ${venta.vendedor?.apellidos || ''}`);
    lines.push(`Cliente: ${venta.cliente?.razonSocial || 'PUBLICO EN GENERAL'}`);
    lines.push(`Tipo: ${venta.tipoVenta === 'CREDITO' ? 'CREDITO' : 'CONTADO'}`);
    lines.push('-'.repeat(width));
    lines.push('PRODUCTO            CANT   PRECIO   TOTAL');
    lines.push('-'.repeat(width));

    for (const d of venta.detalles) {
      const nombre = (d.producto?.descripcionCorta || 'Producto').substring(0, 18).padEnd(18);
      const cant = String(Number(d.cantidad)).padStart(4);
      const precio = Number(d.precioUnitario).toFixed(2).padStart(8);
      const total = Number(d.total).toFixed(2).padStart(7);
      lines.push(`${nombre} ${cant} ${precio} ${total}`);
    }

    lines.push('-'.repeat(width));
    lines.push(`SUBTOTAL:${' '.repeat(width - 9)}${Number(venta.subtotal).toFixed(2).padStart(9)}`);
    if (Number(venta.descuento) > 0) {
      lines.push(`DESCUENTO:${' '.repeat(width - 11)}${Number(venta.descuento).toFixed(2).padStart(9)}`);
    }
    lines.push(`IVA 16%:${' '.repeat(width - 8)}${Number(venta.iva).toFixed(2).padStart(10)}`);
    lines.push('='.repeat(width));
    lines.push(`TOTAL:${' '.repeat(width - 6)}$${Number(venta.total).toFixed(2).padStart(8)}`);
    lines.push('='.repeat(width));

    if (venta.pagos?.length > 0) {
      lines.push('');
      lines.push('PAGOS:');
      for (const p of venta.pagos) {
        lines.push(`  ${p.metodoPago}: $${Number(p.monto).toFixed(2)}`);
        if (Number(p.cambio) > 0) lines.push(`  CAMBIO: $${Number(p.cambio).toFixed(2)}`);
      }
    }

    if (venta.cfdiComplemento?.uuid) {
      lines.push('');
      lines.push(center('CFDI'));
      lines.push(center(venta.cfdiComplemento.uuid));
    }

    lines.push('');
    lines.push(center('¡GRACIAS POR SU COMPRA!'));
    lines.push('');
    lines.push('');
    return lines.join('\n');
  }

  private generateHtmlTicket(venta: any, config: any): string {
    const empresa = config?.empresaNombre || 'ERP Abarrotes';
    const sucursal = venta.sucursal?.nombre || 'Matriz';

    return `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><title>Ticket ${venta.folio}</title>
<style>
  body { font-family: 'Courier New', monospace; font-size: 11px; width: 280px; margin: 0 auto; padding: 10px; }
  .center { text-align: center; }
  .line { border-top: 1px dashed #000; margin: 5px 0; }
  table { width: 100%; font-size: 10px; }
  td { padding: 2px 0; }
  .total { font-size: 14px; font-weight: bold; }
  @media print { body { width: 100%; } }
</style></head>
<body>
  <div class="center"><b>${empresa}</b></div>
  <div class="center">${sucursal}</div>
  <div class="center">RFC: ${config?.empresaRfc || ''}</div>
  <div class="line"></div>
  <div>Folio: ${venta.folio}</div>
  <div>Fecha: ${new Date(venta.createdAt).toLocaleString('es-MX')}</div>
  <div>Vendedor: ${venta.vendedor?.nombre || 'Sistema'}</div>
  <div>Cliente: ${venta.cliente?.razonSocial || 'PUBLICO EN GENERAL'}</div>
  <div class="line"></div>
  <table>
    <tr><th align="left">Producto</th><th>Cant</th><th>Precio</th><th>Total</th></tr>
    ${venta.detalles.map((d: any) => `
    <tr>
      <td>${d.producto?.descripcionCorta || 'Producto'}</td>
      <td align="center">${Number(d.cantidad)}</td>
      <td align="right">$${Number(d.precioUnitario).toFixed(2)}</td>
      <td align="right">$${Number(d.total).toFixed(2)}</td>
    </tr>`).join('')}
  </table>
  <div class="line"></div>
  <div>Subtotal: $${Number(venta.subtotal).toFixed(2)}</div>
  <div>IVA (16%): $${Number(venta.iva).toFixed(2)}</div>
  ${venta.pagos?.map((p: any) => `<div>${p.metodoPago}: $${Number(p.monto).toFixed(2)}</div>`).join('') || ''}
  <div class="line"></div>
  <div class="total">TOTAL: $${Number(venta.total).toFixed(2)}</div>
  <div class="line"></div>
  ${venta.cfdiComplemento?.uuid ? `<div class="center">CFDI: ${venta.cfdiComplemento.uuid}</div>` : ''}
  <div class="center">¡GRACIAS POR SU COMPRA!</div>
</body></html>`;
  }
}
