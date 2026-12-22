import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { esDia, hoy, inicioDelDia, sumarDias } from '../common/utils/fechas';

const r2 = (n: number) => Math.round(n * 100) / 100;

export interface FilaAjusteMerma {
  fecha: Date;
  tipo: 'AJUSTE_POSITIVO' | 'AJUSTE_NEGATIVO' | 'MERMA';
  folio: string;
  codigo: string;
  producto: string;
  almacen: string;
  /** Con signo: lo que entró (+) o salió (−) del inventario. */
  cantidad: number;
  /** Con signo, a costo. */
  costo: number;
  motivo: string;
  evitable: boolean | null;
  usuario: string;
}

/** Totales del reporte: lo que sobró, lo que faltó en conteos y lo que se mermó. */
export function totalesAjustesMermas(filas: Pick<FilaAjusteMerma, 'tipo' | 'costo'>[]) {
  const suma = (t: FilaAjusteMerma['tipo']) => r2(filas.filter((f) => f.tipo === t).reduce((s, f) => s + f.costo, 0));
  const sobrantes = suma('AJUSTE_POSITIVO');
  const faltantes = suma('AJUSTE_NEGATIVO');
  const mermas = suma('MERMA');
  return { sobrantes, faltantes, mermas, neto: r2(sobrantes + faltantes + mermas) };
}

/**
 * Ajustes de inventario y mermas en un solo reporte, todo a costo (Fase 5, ADR-015, como
 * el AdjustmentsReport del CRM): son las dos formas en que la mercancía aparece o
 * desaparece sin venta ni compra. Los ajustes que regresan una merma cancelada no
 * cuentan (la merma cancelada ya no aparece).
 */
@Injectable()
export class AjustesMermasService {
  constructor(private prisma: PrismaService, private tenantScope: TenantScopeService) {}

  async reporte(query: { fechaInicio?: string; fechaFin?: string }, tenantId?: number | null) {
    const hasta = esDia(query.fechaFin) ? query.fechaFin : hoy();
    const desde = esDia(query.fechaInicio) ? query.fechaInicio : hasta.slice(0, 8) + '01';
    const instantes = { gte: inicioDelDia(desde), lt: inicioDelDia(sumarDias(hasta, 1)) };
    const almacenIds = await this.tenantScope.getAlmacenIdsForTenant(tenantId);
    const enAlmacen = almacenIds !== null ? { almacenId: { in: almacenIds } } : {};
    const producto = { select: { codigoInterno: true, descripcionCorta: true } };
    const usuario = { select: { nombre: true, apellidos: true } };
    const nombre = (u?: { nombre: string; apellidos: string | null } | null) => [u?.nombre, u?.apellidos].filter(Boolean).join(' ');

    const [ajustes, mermas] = await Promise.all([
      this.prisma.movimientoInventario.findMany({
        where: {
          tipoMovimiento: { in: ['AJUSTE_POSITIVO', 'AJUSTE_NEGATIVO'] },
          fechaMovimiento: instantes,
          // Con NOT a secas se perderían los ajustes sin referencia (NULL ≠ 'MERMA' es NULL en SQL).
          OR: [{ referenciaTipo: null }, { referenciaTipo: { not: 'MERMA' } }],
          ...enAlmacen,
        },
        include: { producto, almacen: { select: { nombre: true } }, usuario },
        orderBy: { fechaMovimiento: 'desc' },
      }),
      this.prisma.merma.findMany({
        where: { estatus: 'ACTIVA', fecha: instantes, ...enAlmacen },
        include: { producto, almacen: { select: { nombre: true } }, usuario },
        orderBy: { fecha: 'desc' },
      }),
    ]);
    const motivos = new Map(
      (await this.prisma.motivo.findMany({ where: { id: { in: [...new Set(mermas.map((m) => m.motivoId))] } } })).map((m) => [m.id, m]),
    );

    const filas: FilaAjusteMerma[] = [
      ...ajustes.map((a) => {
        const signo = a.tipoMovimiento === 'AJUSTE_POSITIVO' ? 1 : -1;
        return {
          fecha: a.fechaMovimiento,
          tipo: a.tipoMovimiento as 'AJUSTE_POSITIVO' | 'AJUSTE_NEGATIVO',
          folio: `AJ-${a.id}`,
          codigo: a.producto.codigoInterno ?? '',
          producto: a.producto.descripcionCorta,
          almacen: a.almacen.nombre,
          cantidad: signo * Math.abs(Number(a.cantidad)),
          costo: r2(signo * Math.abs(Number(a.costoTotal ?? 0))),
          motivo: a.observaciones ?? '',
          evitable: null,
          usuario: nombre(a.usuario),
        };
      }),
      ...mermas.map((m) => {
        const motivo = motivos.get(m.motivoId);
        return {
          fecha: m.fecha,
          tipo: 'MERMA' as const,
          folio: m.folio,
          codigo: m.producto.codigoInterno ?? '',
          producto: m.producto.descripcionCorta,
          almacen: m.almacen.nombre,
          cantidad: -Number(m.cantidad),
          costo: -r2(Number(m.costoTotal)),
          motivo: [motivo?.descripcion, m.notas].filter(Boolean).join(': '),
          evitable: motivo?.evitable ?? null,
          usuario: nombre(m.usuario),
        };
      }),
    ].sort((a, b) => b.fecha.getTime() - a.fecha.getTime());

    return { desde, hasta, totales: totalesAjustesMermas(filas), filas };
  }
}
