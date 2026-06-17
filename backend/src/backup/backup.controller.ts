import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { BackupService } from './backup.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';

@ApiTags('Backup')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('backup')
export class BackupController {
  constructor(private readonly service: BackupService) {}

  @Post()
  @Permissions('backup.create')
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
}
