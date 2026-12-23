import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards, UseInterceptors, UploadedFile, ParseIntPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ProductsService } from './products.service';
import { BarcodeService } from './barcode.service';
import { PriceService } from './price.service';
import { PaqueteService } from './paquete.service';
import { GuardarPaqueteDto } from './dto/paquete.dto';
import { ResurtidoService } from './resurtido.service';
import { FiltroResurtidoDto, GuardarMinimosDto, GuardarProveedorDto } from './dto/resurtido.dto';
import { CreateProductDto, UpdateProductDto, ProductFilterDto } from './dto/create-product.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Audit } from '../common/decorators/audit.decorator';
import { FileInterceptor } from '@nestjs/platform-express';
import { Express } from 'express';

@ApiTags('Productos')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('products')
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly barcodeService: BarcodeService,
    private readonly priceService: PriceService,
    private readonly paqueteService: PaqueteService,
    private readonly resurtidoService: ResurtidoService,
  ) {}

  @Get()
  @Permissions('products.read')
  @ApiOperation({ summary: 'Listar productos con filtros' })
  async findAll(@Query() query: ProductFilterDto) {
    return this.productsService.findAll(query);
  }

  @Get('categories')
  @Permissions('products.read')
  @ApiOperation({ summary: 'Obtener categorías' })
  async getCategories() {
    return this.productsService.getCategories();
  }

  @Post('categories')
  @Permissions('products.create')
  @ApiOperation({ summary: 'Crear categoría' })
  async createCategory(@Body() data: { codigo: string; nombre: string; categoriaPadreId?: number }) {
    return this.productsService.createCategory(data);
  }

  @Put('categories/:id')
  @Permissions('products.update')
  @ApiOperation({ summary: 'Actualizar categoría' })
  async updateCategory(@Param('id') id: string, @Body() data: { codigo?: string; nombre?: string; activo?: boolean; categoriaPadreId?: number | null }) {
    return this.productsService.updateCategory(+id, data);
  }

  @Get('brands')
  @Permissions('products.read')
  @ApiOperation({ summary: 'Obtener marcas' })
  async getBrands() {
    return this.productsService.getBrands();
  }

  @Post('brands')
  @Permissions('products.create')
  @ApiOperation({ summary: 'Crear marca' })
  async createBrand(@Body() data: { nombre: string }) {
    return this.productsService.createBrand(data);
  }

  @Put('brands/:id')
  @Permissions('products.update')
  @ApiOperation({ summary: 'Actualizar marca' })
  async updateBrand(@Param('id') id: string, @Body() data: { nombre?: string; activo?: boolean }) {
    return this.productsService.updateBrand(+id, data);
  }

  @Get('units')
  @Permissions('products.read')
  @ApiOperation({ summary: 'Obtener unidades de medida' })
  async getUnits() {
    return this.productsService.getUnits();
  }

  @Post('units')
  @Permissions('products.create')
  @ApiOperation({ summary: 'Crear unidad de medida' })
  async createUnit(@Body() data: { codigo: string; nombre: string; abreviacion: string; tipo?: string }) {
    return this.productsService.createUnit(data);
  }

  @Put('units/:id')
  @Permissions('products.update')
  @ApiOperation({ summary: 'Actualizar unidad de medida' })
  async updateUnit(@Param('id') id: string, @Body() data: { codigo?: string; nombre?: string; abreviacion?: string; tipo?: string; activo?: boolean }) {
    return this.productsService.updateUnit(+id, data);
  }

  @Get('barcode/:code')
  @Permissions('products.read')
  @ApiOperation({ summary: 'Buscar producto por código de barras' })
  async searchBarcode(@Param('code') code: string) {
    return this.productsService.searchBarcode(code);
  }

  @Get(':id/barcode')
  @Permissions('products.read')
  @ApiOperation({ summary: 'Generar etiqueta de codigo de barras' })
  async barcode(@Param('id') id: string, @Query('copies') copies: string) {
    return this.barcodeService.generateLabel(+id, copies ? +copies : 1);
  }

  @Post('update-prices')
  @Permissions('products.update')
  @Audit('PRODUCTO', 'ACTUALIZAR_PRECIOS_MASIVO', 'WARNING')
  @ApiOperation({ summary: 'Actualizacion masiva de precios' })
  async updatePricesMasivo(@Body() data: any, @CurrentUser('id') userId: number) {
    return this.priceService.updatePricesMasivo(data, userId);
  }

  // Las rutas fijas van antes de ':id'
  @Get('resurtido')
  @Permissions('products.read')
  @ApiOperation({ summary: 'Productos con proveedores y punto de reorden de un almacén' })
  async resurtido(@Query() query: FiltroResurtidoDto, @CurrentUser('tenantId') tenantId: number | null) {
    return this.resurtidoService.listar(query, tenantId);
  }

  @Get('resurtido/almacenes')
  @Permissions('products.read')
  @ApiOperation({ summary: 'Almacenes donde se capturan los mínimos' })
  async almacenesResurtido(@CurrentUser('tenantId') tenantId: number | null) {
    return this.resurtidoService.almacenes(tenantId);
  }

  @Get(':id/resurtido')
  @Permissions('products.read')
  @ApiOperation({ summary: 'Proveedores del producto y sus mínimos por almacén' })
  async resurtidoDeProducto(@Param('id', ParseIntPipe) id: number, @CurrentUser('tenantId') tenantId: number | null) {
    return this.resurtidoService.detalle(id, tenantId);
  }

  @Put(':id/proveedores/:proveedorId')
  @Permissions('products.update')
  @Audit('PRODUCTO', 'EDITAR_PROVEEDOR', 'INFO')
  @ApiOperation({ summary: 'Ligar un proveedor al producto o cambiar su costo o preferencia' })
  async guardarProveedor(
    @Param('id', ParseIntPipe) id: number,
    @Param('proveedorId', ParseIntPipe) proveedorId: number,
    @Body() dto: GuardarProveedorDto,
  ) {
    return this.resurtidoService.guardarProveedor(id, proveedorId, dto);
  }

  @Delete(':id/proveedores/:proveedorId')
  @Permissions('products.update')
  @Audit('PRODUCTO', 'QUITAR_PROVEEDOR', 'INFO')
  @ApiOperation({ summary: 'Quitar un proveedor del producto' })
  async quitarProveedor(@Param('id', ParseIntPipe) id: number, @Param('proveedorId', ParseIntPipe) proveedorId: number) {
    return this.resurtidoService.quitarProveedor(id, proveedorId);
  }

  @Put(':id/resurtido/:almacenId')
  @Permissions('products.update')
  @Audit('PRODUCTO', 'EDITAR_PUNTO_REORDEN', 'INFO')
  @ApiOperation({ summary: 'Guardar el punto de reorden y el «llenar hasta» en un almacén' })
  async guardarMinimos(
    @Param('id', ParseIntPipe) id: number,
    @Param('almacenId', ParseIntPipe) almacenId: number,
    @Body() dto: GuardarMinimosDto,
    @CurrentUser('tenantId') tenantId: number | null,
  ) {
    return this.resurtidoService.guardarMinimos(id, almacenId, dto, tenantId);
  }

  @Get(':id')
  @Permissions('products.read')
  @ApiOperation({ summary: 'Obtener producto por ID' })
  async findOne(@Param('id') id: string) {
    return this.productsService.findOne(+id);
  }

  @Post()
  @Permissions('products.create')
  @ApiOperation({ summary: 'Crear producto' })
  async create(@Body() dto: CreateProductDto, @CurrentUser('id') userId: number) {
    return this.productsService.create(dto, userId);
  }

  @Put(':id')
  @Permissions('products.update')
  @ApiOperation({ summary: 'Actualizar producto' })
  async update(@Param('id') id: string, @Body() dto: UpdateProductDto, @CurrentUser('id') userId: number) {
    return this.productsService.update(+id, dto, userId);
  }

  @Get(':id/paquete')
  @Permissions('products.read')
  @ApiOperation({ summary: 'Componentes, vigencia y máximo por venta de un paquete' })
  async paquete(@Param('id') id: string) {
    return this.paqueteService.obtener(+id);
  }

  @Put(':id/paquete')
  @Permissions('products.update')
  @Audit('PRODUCTO', 'EDITAR_PAQUETE', 'INFO')
  @ApiOperation({ summary: 'Guardar los componentes de un paquete (vacío: deja de ser paquete)' })
  async guardarPaquete(@Param('id') id: string, @Body() dto: GuardarPaqueteDto) {
    return this.paqueteService.guardar(+id, dto);
  }

  @Post(':id/image')
  @Permissions('products.update')
  @UseInterceptors(FileInterceptor('image'))
  @ApiOperation({ summary: 'Subir imagen de producto' })
  async uploadImage(@Param('id') id: string, @UploadedFile() file: Express.Multer.File) {
    return this.productsService.uploadImage(+id, file);
  }
}
