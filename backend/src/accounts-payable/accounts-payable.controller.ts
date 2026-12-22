import { Controller, Get, Post, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AccountsPayableService } from './accounts-payable.service';
import { RegisterPaymentCxpDto } from './dto/accounts-payable.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Audit } from '../common/decorators/audit.decorator';

@ApiTags('Cuentas por Pagar')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('accounts-payable')
export class AccountsPayableController {
  constructor(private readonly service: AccountsPayableService) {}

  @Get()
  @Permissions('accounts_payable.read')
  @ApiOperation({ summary: 'Listar cuentas por pagar' })
  async findAll(@Query() query: any, @CurrentUser('tenantId') tenantId: number | null) {
    return this.service.findAll(query, tenantId);
  }

  @Post('payments')
  @Permissions('accounts_payable.payment')
  @Audit('CUENTA_PAGAR', 'REGISTRAR_PAGO')
  @ApiOperation({ summary: 'Registrar pago' })
  async registerPayment(@Body() dto: RegisterPaymentCxpDto, @CurrentUser('id') userId: number) {
    return this.service.registerPayment(dto, userId);
  }
}
