import { BadRequestException, NotFoundException } from '@nestjs/common';
import { FiltrosReporteService } from './filtros-reporte.service';

/** "Mis filtros" (ADR-014): cada usuario sólo toca los suyos. */
describe('FiltrosReporteService', () => {
  const prisma: any = {
    filtroReporte: {
      upsert: jest.fn(async (a) => ({ id: 1, ...a.create })),
      deleteMany: jest.fn(async () => ({ count: 0 })),
      findMany: jest.fn(async () => []),
    },
  };
  const svc = new FiltrosReporteService(prisma);

  it('valores: texto, número o lista corta; nada de objetos', () => {
    expect(FiltrosReporteService.limpiarValor('x'.repeat(150))).toHaveLength(100);
    expect(FiltrosReporteService.limpiarValor(5)).toBe(5);
    expect(FiltrosReporteService.limpiarValor(['a', 'b'])).toEqual(['a', 'b']);
    expect(FiltrosReporteService.limpiarValor('')).toBeNull();
    expect(() => FiltrosReporteService.limpiarValor({ $gt: 1 })).toThrow(BadRequestException);
    expect(() => FiltrosReporteService.limpiarValor([1, 2])).toThrow(BadRequestException);
  });

  it('guarda sin fechas, con el nombre recortado, por usuario y reporte', async () => {
    await svc.guardar(7, {
      reporte: 'sales', nombre: '  Mayoreo  ',
      filtros: { coincidir: 'todas', condiciones: [{ f: 'total', op: 'mayor', v: 1000, v2: 99 }, { f: 'fecha', op: 'entre', v: '2026-12-01', v2: '2026-12-31' }] },
    } as any);
    const arg = prisma.filtroReporte.upsert.mock.calls[0][0];
    expect(arg.where.usuarioId_reporte_nombre).toEqual({ usuarioId: 7, reporte: 'sales', nombre: 'Mayoreo' });
    // v2 sólo se guarda en "entre".
    expect(arg.create.filtros.condiciones[0]).toEqual({ f: 'total', op: 'mayor', v: 1000 });
    expect(arg.create.filtros.condiciones[1].v2).toBe('2026-12-31');
  });

  it('borrar el filtro de otro usuario: no encontrado', async () => {
    await expect(svc.borrar(7, 99)).rejects.toThrow(NotFoundException);
    expect(prisma.filtroReporte.deleteMany).toHaveBeenCalledWith({ where: { id: 99, usuarioId: 7 } });
  });

  it('reporte desconocido al listar: 400', async () => {
    await expect(svc.listar(7, 'nomina-secreta')).rejects.toThrow(BadRequestException);
  });
});
