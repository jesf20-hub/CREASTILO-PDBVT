import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateMotivoDto, UpdateMotivoDto } from './motivos.dto';

@Injectable()
export class MotivosService {
  constructor(private prisma: PrismaService) {}

  findAll(tipo?: string, incluirInactivos = false) {
    return this.prisma.motivo.findMany({
      where: { ...(tipo ? { tipo } : {}), ...(incluirInactivos ? {} : { activo: true }) },
      orderBy: [{ tipo: 'asc' }, { descripcion: 'asc' }],
    });
  }

  async create(dto: CreateMotivoDto) {
    try {
      return await this.prisma.motivo.create({ data: { tipo: dto.tipo, descripcion: dto.descripcion.trim(), evitable: dto.evitable ?? true } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new BadRequestException('Ese motivo ya existe para ese tipo');
      }
      throw e;
    }
  }

  async update(id: number, dto: UpdateMotivoDto) {
    const m = await this.prisma.motivo.findUnique({ where: { id } });
    if (!m) throw new NotFoundException('Motivo no encontrado');
    return this.prisma.motivo.update({
      where: { id },
      data: { descripcion: dto.descripcion?.trim(), activo: dto.activo, evitable: dto.evitable },
    });
  }

  /** No se borra: las ventas, retiros y devoluciones viejas lo siguen citando. */
  async desactivar(id: number) {
    return this.update(id, { activo: false });
  }
}
