import { Controller, Get, Query, Param, Res, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { ReportsService } from './reports.service';
import { ExportService } from '../common/export.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';

@ApiTags('Reportes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly reportsService: ReportsService,
    private readonly exportService: ExportService,
  ) {}

  @Get('inventory')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Reporte de inventarios' })
  async inventoryReport(@Query() query: any) {
    return this.reportsService.inventoryReport(query);
  }

  @Get('sales')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Reporte de ventas' })
  async salesReport(@Query() query: any) {
    return this.reportsService.salesReport(query);
  }

  @Get('purchases')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Reporte de compras' })
  async purchasesReport(@Query() query: any) {
    return this.reportsService.purchasesReport(query);
  }

  @Get('top-products')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Top productos vendidos' })
  async topProducts(
    @Query('fechaInicio') fechaInicio: string,
    @Query('fechaFin') fechaFin: string,
    @Query('limit') limit?: string,
  ) {
    return this.reportsService.topProducts(fechaInicio, fechaFin, limit ? +limit : 10);
  }

  // ==================== REPORTES FINANCIEROS ====================

  @Get('financial/income-statement/:periodoId')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Estado de Resultados' })
  async incomeStatement(@Param('periodoId') periodoId: string) {
    return this.reportsService.incomeStatement(+periodoId);
  }

  @Get('financial/balance-sheet/:periodoId')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Balance General' })
  async balanceSheet(@Param('periodoId') periodoId: string) {
    return this.reportsService.balanceSheet(+periodoId);
  }

  @Get('financial/cash-flow/:periodoId')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Flujo de Efectivo' })
  async cashFlow(@Param('periodoId') periodoId: string) {
    return this.reportsService.cashFlow(+periodoId);
  }

  @Get('export/:type')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Exportar reporte a CSV o Excel' })
  async exportReport(
    @Param('type') type: string,
    @Query() query: any,
    @Res() res: any,
  ) {
    let data: any[] = [];
    if (type === 'inventory') {
      data = await this.reportsService.inventoryReport(query);
    } else if (type === 'sales') {
      const r = await this.reportsService.salesReport(query);
      data = r.ventas || [];
    } else if (type === 'top-products') {
      data = await this.reportsService.topProducts(query.fechaInicio, query.fechaFin);
    }

    const format = query.format || 'csv';
    if (format === 'xls') {
      const xls = this.exportService.toExcel(data, `reporte-${type}`);
      res.setHeader('Content-Type', xls.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${xls.filename}"`);
      return res.send(xls.content);
    }
    const csv = this.exportService.toCSV(data, `reporte-${type}`);
    res.setHeader('Content-Type', csv.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${csv.filename}"`);
    return res.send(csv.content);
  }

  @Get('client-profitability')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Rentabilidad por cliente' })
  async clientProfitability() {
    return this.reportsService.clientProfitability();
  }

  @Get('inventory-rotation')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Rotacion de inventario' })
  async inventoryRotation() {
    return this.reportsService.inventoryRotation();
  }

  @Get('sales-by-category')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Ventas por categoria' })
  async salesByCategory(@Query() query: any) {
    return this.reportsService.salesByCategory(query);
  }

  @Get('monthly-sales')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Ventas mensuales por ejercicio' })
  async monthlySales(@Query('ejercicio') ejercicio: string) {
    return this.reportsService.monthlySales(+ejercicio || new Date().getFullYear());
  }
}
