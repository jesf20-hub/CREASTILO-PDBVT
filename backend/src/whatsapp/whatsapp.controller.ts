import { Controller, Post, Param, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { WhatsAppService } from './whatsapp.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

@ApiTags('WhatsApp')
@UseGuards(JwtAuthGuard)
@Controller('whatsapp')
export class WhatsAppController {
  constructor(private readonly service: WhatsAppService) {}

  @Post('factura/:ventaId') @ApiOperation({ summary: 'Enviar factura por WhatsApp' })
  async factura(@Param('ventaId') id: string) { return this.service.enviarFactura(+id); }

  @Post('recordatorio/:cuentaId') @ApiOperation({ summary: 'Enviar recordatorio de pago' })
  async recordatorio(@Param('cuentaId') id: string) { return this.service.enviarRecordatorioPago(+id); }

  @Post('cotizacion/:id') @ApiOperation({ summary: 'Enviar cotizacion por WhatsApp' })
  async cotizacion(@Param('id') id: string) { return this.service.enviarCotizacion(+id); }

  @Post('estado-cuenta/:clienteId') @ApiOperation({ summary: 'Enviar estado de cuenta' })
  async estadoCuenta(@Param('clienteId') id: string) { return this.service.enviarEstadoCuenta(+id); }
}
