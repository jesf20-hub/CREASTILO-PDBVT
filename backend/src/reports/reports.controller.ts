import { Body, Controller, Delete, Get, ParseIntPipe, Put, Query, Param, Res, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { ReportsService } from './reports.service';
import { ExportService } from '../common/export.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Audit } from '../common/decorators/audit.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { FiltrosReporteService } from './filtros-reporte.service';
import { GuardarFiltroDto } from './filtros-reporte.dto';
import { RentabilidadService } from './rentabilidad.service';
import { AjustesMermasService } from './ajustes-mermas.service';

@ApiTags('Reportes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly reportsService: ReportsService,
    private readonly exportService: ExportService,
    private readonly filtros: FiltrosReporteService,
    private readonly rentabilidad: RentabilidadService,
    private readonly ajustesMermas: AjustesMermasService,
  ) {}

  // ---- Mis filtros (ADR-014): cada quien los suyos ----

  @Get('filtros')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Mis filtros guardados (de un reporte o de todos)' })
  misFiltros(@CurrentUser('id') userId: number, @Query('reporte') reporte?: string) {
    return this.filtros.listar(userId, reporte);
  }

  @Put('filtros')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Guardar un filtro con nombre (mismo nombre: lo reemplaza)' })
  guardarFiltro(@CurrentUser('id') userId: number, @Body() dto: GuardarFiltroDto) {
    return this.filtros.guardar(userId, dto);
  }

  @Delete('filtros/:id')
  @Permissions('reports.read')
  borrarFiltro(@CurrentUser('id') userId: number, @Param('id', ParseIntPipe) id: number) {
    return this.filtros.borrar(userId, id);
  }

  @Get('inventory')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Reporte de inventarios' })
  async inventoryReport(@Query() query: any, @CurrentUser('tenantId') tenantId: number | null) {
    return this.reportsService.inventoryReport(query, tenantId);
  }

  @Get('sales')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Reporte de ventas' })
  async salesReport(@Query() query: any, @CurrentUser('tenantId') tenantId: number | null) {
    return this.reportsService.salesReport(query, tenantId);
  }

  @Get('purchases')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Reporte de compras' })
  async purchasesReport(@Query() query: any, @CurrentUser('tenantId') tenantId: number | null) {
    return this.reportsService.purchasesReport(query, tenantId);
  }

  @Get('top-products')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Top productos vendidos' })
  async topProducts(
    @Query('fechaInicio') fechaInicio: string,
    @Query('fechaFin') fechaFin: string,
    @Query('limit') limit: string,
    @CurrentUser('tenantId') tenantId: number | null,
  ) {
    return this.reportsService.topProducts(fechaInicio, fechaFin, limit ? +limit : 10, tenantId);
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
  @Audit('REPORTE', 'EXPORTAR')
  @ApiOperation({ summary: 'Exportar reporte a CSV o Excel' })
  @ApiQuery({ name: 'periodoId', required: false, description: 'Requerido para income-statement, balance-sheet y cash-flow' })
  async exportReport(
    @Param('type') type: string,
    @Query() query: any,
    @Res() res: any,
    @CurrentUser('tenantId') tenantId: number | null,
  ) {
    let data: any[] = [];

    switch (type) {
      case 'inventory':
        data = await this.reportsService.inventoryReport(query, tenantId);
        break;
      case 'sales': {
        const r = await this.reportsService.salesReport(query, tenantId);
        data = r.ventas || [];
        break;
      }
      case 'top-products':
        data = await this.reportsService.topProducts(query.fechaInicio, query.fechaFin, 10, tenantId);
        break;
      case 'client-profitability':
        data = await this.reportsService.clientProfitability(tenantId);
        break;
      case 'inventory-rotation':
        data = await this.reportsService.inventoryRotation(tenantId);
        break;
      case 'income-statement': {
        const r = await this.reportsService.incomeStatement(+query.periodoId);
        data = [
          ...r.ingresos.cuentas.map((c: any) => ({ seccion: 'INGRESO', ...c })),
          ...r.costos.cuentas.map((c: any) => ({ seccion: 'COSTO', ...c })),
          ...r.gastos.cuentas.map((c: any) => ({ seccion: 'GASTO', ...c })),
          { seccion: 'TOTAL', cuenta: 'Utilidad Bruta', codigo: '', tipo: '', monto: r.utilidadBruta },
          { seccion: 'TOTAL', cuenta: 'Utilidad Neta', codigo: '', tipo: '', monto: r.utilidadNeta },
        ];
        break;
      }
      case 'balance-sheet': {
        const r = await this.reportsService.balanceSheet(+query.periodoId);
        data = [
          ...r.activo.cuentas.map((c: any) => ({ seccion: 'ACTIVO', ...c })),
          ...r.pasivo.cuentas.map((c: any) => ({ seccion: 'PASIVO', ...c })),
          ...r.capital.cuentas.map((c: any) => ({ seccion: 'CAPITAL', ...c })),
          { seccion: 'TOTAL', codigo: '', nombre: 'Total Activo', tipo: '', naturaleza: '', monto: r.activo.total },
          { seccion: 'TOTAL', codigo: '', nombre: 'Total Pasivo + Capital', tipo: '', naturaleza: '', monto: r.pasivo.total + r.capital.total },
        ];
        break;
      }
      case 'cash-flow': {
        const r = await this.reportsService.cashFlow(+query.periodoId);
        data = [
          ...r.entradas.map((e: any) => ({ tipo: 'ENTRADA', ...e })),
          ...r.salidas.map((s: any) => ({ tipo: 'SALIDA', ...s })),
          { tipo: 'TOTAL', poliza: '', cuenta: '', concepto: 'Saldo Final', monto: r.saldoFinal },
        ];
        break;
      }
      default:
        data = [];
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

  @Get('rentabilidad')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Utilidad real del periodo: ventas menos costo, devoluciones y merma, por producto' })
  async rentabilidadReal(@Query() query: any, @CurrentUser('tenantId') tenantId: number | null) {
    return this.rentabilidad.calcular(query, tenantId);
  }

  @Get('ajustes-mermas')
  @Permissions('reports.read', 'mermas.read')
  @ApiOperation({ summary: 'Ajustes de inventario y mermas del periodo, a costo' })
  async ajustesYMermas(@Query() query: any, @CurrentUser('tenantId') tenantId: number | null) {
    return this.ajustesMermas.reporte(query, tenantId);
  }

  @Get('client-profitability')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Rentabilidad por cliente' })
  async clientProfitability(@CurrentUser('tenantId') tenantId: number | null) {
    return this.reportsService.clientProfitability(tenantId);
  }

  @Get('inventory-rotation')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Rotacion de inventario' })
  async inventoryRotation(@CurrentUser('tenantId') tenantId: number | null) {
    return this.reportsService.inventoryRotation(tenantId);
  }

  @Get('sales-by-category')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Ventas por categoria' })
  async salesByCategory(@Query() query: any, @CurrentUser('tenantId') tenantId: number | null) {
    return this.reportsService.salesByCategory(query, tenantId);
  }

  @Get('monthly-sales')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Ventas mensuales por ejercicio' })
  async monthlySales(@Query('ejercicio') ejercicio: string, @CurrentUser('tenantId') tenantId: number | null) {
    return this.reportsService.monthlySales(+ejercicio || new Date().getFullYear(), tenantId);
  }
}
