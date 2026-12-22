import { Controller, Get, Post, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AccountsReceivableService } from './accounts-receivable.service';
import { RegisterPaymentDto, AccountsReceivableFilterDto } from './dto/accounts-receivable.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Audit } from '../common/decorators/audit.decorator';

@ApiTags('Cuentas por Cobrar')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('accounts-receivable')
export class AccountsReceivableController {
  constructor(private readonly service: AccountsReceivableService) {}

  @Get()
  @Permissions('accounts_receivable.read')
  @ApiOperation({ summary: 'Listar cuentas por cobrar' })
  async findAll(@Query() query: AccountsReceivableFilterDto, @CurrentUser('tenantId') tenantId: number | null) {
    return this.service.findAll(query, tenantId);
  }

  @Get('aging')
  @Permissions('accounts_receivable.read')
  @ApiOperation({ summary: 'Reporte de antigüedad de saldos' })
  async getAging() {
    return this.service.getAgingReport();
  }

  @Post('payments')
  @Permissions('accounts_receivable.payment')
  @Audit('CUENTA_COBRAR', 'REGISTRAR_ABONO')
  @ApiOperation({ summary: 'Registrar abono' })
  async registerPayment(@Body() dto: RegisterPaymentDto, @CurrentUser('id') userId: number) {
    return this.service.registerPayment(dto, userId);
  }
}
