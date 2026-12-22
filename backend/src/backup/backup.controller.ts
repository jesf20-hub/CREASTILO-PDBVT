import { Controller, Get, Post, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { BackupService } from './backup.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Audit } from '../common/decorators/audit.decorator';

@ApiTags('Backup')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('backup')
export class BackupController {
  constructor(private readonly service: BackupService) {}

  @Post()
  @Permissions('backup.create')
  @Audit('BACKUP', 'CREAR')
  @ApiOperation({ summary: 'Crear backup de BD' })
  async create() {
    return this.service.createBackup();
  }

  @Get()
  @Permissions('backup.read')
  @ApiOperation({ summary: 'Listar backups disponibles' })
  async list() {
    return this.service.listBackups();
  }

  @Post('restore/:filename')
  @Permissions('backup.restore')
  @Audit('BACKUP', 'RESTAURAR', 'WARNING')
  @ApiOperation({ summary: 'Restaurar la BD desde un backup existente (destructivo — usa --clean)' })
  async restore(@Param('filename') filename: string) {
    return this.service.restoreBackup(filename);
  }

  @Delete(':filename')
  @Permissions('backup.delete')
  @Audit('BACKUP', 'ELIMINAR', 'WARNING')
  @ApiOperation({ summary: 'Eliminar un archivo de backup' })
  async remove(@Param('filename') filename: string) {
    return this.service.deleteBackup(filename);
  }
}
