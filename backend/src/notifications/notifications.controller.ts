import { Controller, Get, Put, Post, Param, Query, Body, ParseIntPipe, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { EmailService } from './email.service';
import { UpdateEmailConfigDto, SendTestEmailDto } from './dto/email-config.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { Audit } from '../common/decorators/audit.decorator';

// Antes sin ningún guard: cualquiera, sin autenticarse, podía disparar el envío de
// una factura, un recordatorio de cobro o una alerta de stock para cualquier ID.
@ApiTags('Notificaciones')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('notifications/email')
export class NotificationsController {
  constructor(private readonly emailService: EmailService) {}

  @Post('invoice/:ventaId')
  @Permissions('notifications.create')
  @ApiOperation({ summary: 'Reenviar factura por email' })
  async sendInvoice(@Param('ventaId', ParseIntPipe) ventaId: number) {
    return this.emailService.sendInvoice(ventaId);
  }

  @Post('reminder/:cuentaId')
  @Permissions('notifications.create')
  @ApiOperation({ summary: 'Enviar recordatorio de cobro' })
  async sendReminder(@Param('cuentaId', ParseIntPipe) cuentaId: number) {
    return this.emailService.sendPaymentReminder(cuentaId);
  }

  @Post('low-stock/:productoId')
  @Permissions('notifications.create')
  @ApiOperation({ summary: 'Enviar alerta de stock bajo' })
  async sendLowStockAlert(@Param('productoId', ParseIntPipe) productoId: number) {
    return this.emailService.sendLowStockAlert(productoId);
  }

  // Antes EmailPage.tsx (frontend) llamaba a estos 3 endpoints y no existían —
  // fallaban en silencio por los `.catch(() => [])` del cliente. Ver ADR-008.

  @Get('history')
  @Permissions('notifications.read')
  @ApiOperation({ summary: 'Historial de correos enviados' })
  async history(@Query() query: any) {
    return this.emailService.getHistory(query);
  }

  @Get('config')
  @Permissions('notifications.read')
  @ApiOperation({ summary: 'Configuración SMTP actual (sin exponer la contraseña)' })
  async getConfig() {
    return this.emailService.getConfig();
  }

  @Put('config')
  @Permissions('notifications.update')
  @Audit('EMAIL_CONFIG', 'ACTUALIZAR', 'WARNING')
  @ApiOperation({ summary: 'Actualizar configuración SMTP (queda guardada en BD, con prioridad sobre .env)' })
  async updateConfig(@Body() dto: UpdateEmailConfigDto) {
    return this.emailService.updateConfig(dto);
  }

  @Post('test')
  @Permissions('notifications.create')
  @ApiOperation({ summary: 'Enviar un correo de prueba con la configuración actual' })
  async sendTest(@Body() dto: SendTestEmailDto) {
    return this.emailService.sendTest(dto.to);
  }
}
