import { Controller, Get, Post, Put, Body, Param, Query, UseGuards, UseInterceptors, UploadedFile } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ClientsService } from './clients.service';
import { EstadoCuentaService } from './estado-cuenta.service';
import { CreateClientDto, UpdateClientDto } from './dto/client.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { FileInterceptor } from '@nestjs/platform-express';

@ApiTags('Clientes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('clients')
export class ClientsController {
  constructor(
    private readonly clientsService: ClientsService,
    private readonly estadoCuentaService: EstadoCuentaService,
  ) {}

  @Get()
  @Permissions('clients.read')
  @ApiOperation({ summary: 'Listar clientes' })
  async findAll(@Query() query: any) {
    return this.clientsService.findAll(query);
  }

  @Get(':id/estado-cuenta')
  @Permissions('sales.read')
  @ApiOperation({ summary: 'Estado de cuenta del cliente' })
  async estadoCuenta(@Param('id') id: string) {
    return this.estadoCuentaService.getEstadoCuenta(+id);
  }

  @Get(':id')
  @Permissions('clients.read')
  @ApiOperation({ summary: 'Obtener cliente' })
  async findOne(@Param('id') id: string) {
    return this.clientsService.findOne(+id);
  }

  @Post()
  @Permissions('clients.create')
  @ApiOperation({ summary: 'Crear cliente' })
  async create(@Body() dto: CreateClientDto) {
    return this.clientsService.create(dto);
  }

  @Post('import-csv')
  @Permissions('clients.create')
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({ summary: 'Importar clientes desde CSV' })
  async importCsv(@UploadedFile() file: Express.Multer.File) {
    return this.clientsService.importCsv(file);
  }

  @Put(':id')
  @Permissions('clients.update')
  @ApiOperation({ summary: 'Actualizar cliente' })
  async update(@Param('id') id: string, @Body() dto: UpdateClientDto) {
    return this.clientsService.update(+id, dto);
  }
}
