import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { GuardarFiltroDto, REPORTES } from './filtros-reporte.dto';

/**
 * "Mis filtros" (Fase 4, ADR-014, del ReportFilter del CRM): cada usuario guarda con
 * nombre las condiciones de un reporte. Sólo ve, cambia y borra los suyos. No guarda el
 * periodo: el filtro dice "qué", las fechas las pone la pantalla.
 */
@Injectable()
export class FiltrosReporteService {
  constructor(private prisma: PrismaService) {}

  /** Valor de una condición: texto, número o lista corta de textos; nada más. */
  static limpiarValor(v: unknown): string | number | string[] | null {
    if (v === undefined || v === null || v === '') return null;
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string') return v.slice(0, 100);
    if (Array.isArray(v) && v.length <= 50 && v.every((x) => typeof x === 'string')) return v.map((x) => x.slice(0, 100));
    throw new BadRequestException('Valor de condición no válido');
  }

  async listar(usuarioId: number, reporte?: string) {
    if (reporte && !(REPORTES as readonly string[]).includes(reporte)) throw new BadRequestException('Reporte no válido');
    return this.prisma.filtroReporte.findMany({
      where: { usuarioId, ...(reporte ? { reporte } : {}) },
      orderBy: { nombre: 'asc' },
      select: { id: true, reporte: true, nombre: true, filtros: true, updatedAt: true },
    });
  }

  /** Mismo nombre en el mismo reporte: lo reemplaza. */
  async guardar(usuarioId: number, dto: GuardarFiltroDto) {
    const nombre = dto.nombre.trim();
    if (!nombre) throw new BadRequestException('Ponle nombre al filtro');
    const filtros = {
      coincidir: dto.filtros.coincidir,
      condiciones: dto.filtros.condiciones.map((c) => ({
        f: c.f, op: c.op, v: FiltrosReporteService.limpiarValor(c.v),
        ...(c.op === 'entre' ? { v2: FiltrosReporteService.limpiarValor(c.v2) } : {}),
      })),
    };
    return this.prisma.filtroReporte.upsert({
      where: { usuarioId_reporte_nombre: { usuarioId, reporte: dto.reporte, nombre } },
      create: { usuarioId, reporte: dto.reporte, nombre, filtros },
      update: { filtros },
      select: { id: true, reporte: true, nombre: true, filtros: true, updatedAt: true },
    });
  }

  async borrar(usuarioId: number, id: number) {
    const r = await this.prisma.filtroReporte.deleteMany({ where: { id, usuarioId } });
    if (!r.count) throw new NotFoundException('Filtro no encontrado');
    return { borrado: true };
  }
}
