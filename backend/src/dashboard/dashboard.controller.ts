import { Controller, Get, Query, Param, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { DashboardService } from './dashboard.service';
import { BiService } from './bi.service';
import { PredictiveService } from './predictive.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';

@ApiTags('Dashboard')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('dashboard')
export class DashboardController {
  constructor(
    private readonly dashboardService: DashboardService,
    private readonly biService: BiService,
    private readonly predictiveService: PredictiveService,
  ) {}

  @Get()
  @Permissions('dashboard.read')
  @ApiOperation({ summary: 'Dashboard ejecutivo' })
  async getDashboard() {
    return this.dashboardService.getDashboard();
  }

  @Get('executive')
  @Permissions('dashboard.read')
  @ApiOperation({ summary: 'Dashboard ejecutivo avanzado (BI)' })
  async executive() {
    return this.biService.executiveDashboard();
  }

  @Get('trends')
  @Permissions('dashboard.read')
  @ApiOperation({ summary: 'Tendencias y predicciones' })
  async trends(@Query('type') type: string, @Query('periods') periods: string) {
    return this.biService.trends(type || 'sales', periods ? +periods : 12);
  }

  @Get('alerts')
  @Permissions('dashboard.read')
  @ApiOperation({ summary: 'Sistema de alertas inteligentes' })
  async alerts() {
    return this.biService.alertas();
  }

  @Get('predictive/sales')
  @Permissions('dashboard.read')
  @ApiOperation({ summary: 'Prediccion de ventas IA' })
  async predictiveSales() {
    return this.predictiveService.predictSales();
  }

  @Get('predictive/stock')
  @Permissions('dashboard.read')
  @ApiOperation({ summary: 'Prediccion de stock - productos por agotarse' })
  async predictiveStock() {
    return this.predictiveService.predictStock();
  }
}
