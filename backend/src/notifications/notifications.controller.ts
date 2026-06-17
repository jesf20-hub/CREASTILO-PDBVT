import { Controller, Post, Param, ParseIntPipe } from '@nestjs/common';
import { EmailService } from './email.service';

@Controller('notifications/email')
export class NotificationsController {
  constructor(private readonly emailService: EmailService) {}

  @Post('invoice/:ventaId')
  async sendInvoice(@Param('ventaId', ParseIntPipe) ventaId: number) {
    return this.emailService.sendInvoice(ventaId);
  }

  @Post('reminder/:cuentaId')
  async sendReminder(@Param('cuentaId', ParseIntPipe) cuentaId: number) {
    return this.emailService.sendPaymentReminder(cuentaId);
  }

  @Post('low-stock/:productoId')
  async sendLowStockAlert(@Param('productoId', ParseIntPipe) productoId: number) {
    return this.emailService.sendLowStockAlert(productoId);
  }
}
