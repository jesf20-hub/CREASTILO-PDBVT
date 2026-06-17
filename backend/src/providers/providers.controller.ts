import { Controller, Get, Post, Put, Body, Param, Query, UseGuards, UseInterceptors, UploadedFile } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ProvidersService } from './providers.service';
import { CreateProviderDto, UpdateProviderDto } from './dto/provider.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { FileInterceptor } from '@nestjs/platform-express';

@ApiTags('Proveedores')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('providers')
export class ProvidersController {
  constructor(private readonly providersService: ProvidersService) {}

  @Get()
  @Permissions('providers.read')
  @ApiOperation({ summary: 'Listar proveedores' })
  async findAll(@Query() query: any) {
    return this.providersService.findAll(query);
  }

  @Get(':id')
  @Permissions('providers.read')
  @ApiOperation({ summary: 'Obtener proveedor' })
  async findOne(@Param('id') id: string) {
    return this.providersService.findOne(+id);
  }

  @Post()
  @Permissions('providers.create')
  @ApiOperation({ summary: 'Crear proveedor' })
  async create(@Body() dto: CreateProviderDto) {
    return this.providersService.create(dto);
  }

  @Post('import-csv')
  @Permissions('providers.create')
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({ summary: 'Importar proveedores desde CSV' })
  async importCsv(@UploadedFile() file: Express.Multer.File) {
    return this.providersService.importCsv(file);
  }

  @Put(':id')
  @Permissions('providers.update')
  @ApiOperation({ summary: 'Actualizar proveedor' })
  async update(@Param('id') id: string, @Body() dto: UpdateProviderDto) {
    return this.providersService.update(+id, dto);
  }
}
