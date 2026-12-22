import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateClientDto, UpdateClientDto } from './dto/client.dto';

@Injectable()
export class ClientsService {
  constructor(private prisma: PrismaService) {}

  async findAll(query: { page?: number; limit?: number; search?: string; estatus?: string }) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (query.estatus) where.estatus = query.estatus;
    if (query.search) {
      where.OR = [
        { razonSocial: { contains: query.search, mode: 'insensitive' } },
        { nombreComercial: { contains: query.search, mode: 'insensitive' } },
        { rfc: { contains: query.search, mode: 'insensitive' } },
        { contactoNombre: { contains: query.search, mode: 'insensitive' } },
        { codigo: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.cliente.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.cliente.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: number) {
    const client = await this.prisma.cliente.findUnique({
      where: { id },
      include: {
        contactos: { where: { activo: true } },
        listaPrecio: { select: { id: true, nombre: true, activa: true } },
        ventas: {
          take: 10,
          orderBy: { createdAt: 'desc' },
          include: { detalles: { take: 5 } },
        },
        cuentasCobrar: {
          where: { estatus: { in: ['PENDIENTE', 'VENCIDA'] } },
          orderBy: { fechaVencimiento: 'asc' },
        },
      },
    });
    if (!client) throw new NotFoundException('Cliente no encontrado');
    return client;
  }

  async create(dto: CreateClientDto) {
    const existing = await this.prisma.cliente.findUnique({ where: { codigo: dto.codigo } });
    if (existing) throw new ConflictException('El código de cliente ya existe');

    return this.prisma.cliente.create({ data: dto });
  }

  async update(id: number, dto: UpdateClientDto) {
    await this.findOne(id);
    return this.prisma.cliente.update({ where: { id }, data: dto as any });
  }

  async importCsv(file: any) {
    if (!file) throw new BadRequestException('Archivo CSV requerido');
    const csv = file.buffer.toString('utf-8');
    const lines = csv.split('\n').filter((l) => l.trim());
    if (lines.length < 2) throw new BadRequestException('CSV debe tener encabezados + al menos 1 fila');

    const headers = lines[0].split(',').map((h: string) => h.trim().toLowerCase());
    const results = { created: 0, errors: [] as string[] };

    for (let i = 1; i < lines.length; i++) {
      try {
        const values = lines[i].split(',').map((v: string) => v.trim());
        const row = headers.reduce((obj: any, h: string, idx: number) => { obj[h] = values[idx]; return obj; }, {} as any);

        await this.prisma.cliente.create({
          data: {
            codigo: row.codigo || `CLI-${Date.now()}-${i}`,
            razonSocial: row.razonsocial || row.razon_social || row.nombre || 'Sin nombre',
            rfc: row.rfc || '',
            contactoNombre: row.contactonombre || row.contacto_nombre || '',
            contactoTelefono: row.contactotelefono || row.contacto_telefono || '',
            contactoEmail: row.contactoemail || row.contacto_email || '',
            diasCredito: parseInt(row.diascredito || row.dias_credito || '0', 10),
            limiteCredito: parseFloat(row.limitecredito || row.limite_credito || '0'),
          },
        });
        results.created++;
      } catch (err: any) {
        results.errors.push(`Fila ${i + 1}: ${err.message}`);
      }
    }

    return results;
  }
}
