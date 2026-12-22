import { Module } from '@nestjs/common';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import { ExportService } from '../common/export.service';
import { FiltrosReporteService } from './filtros-reporte.service';

@Module({
  controllers: [ReportsController],
  providers: [ReportsService, ExportService, FiltrosReporteService],
})
export class ReportsModule {}
