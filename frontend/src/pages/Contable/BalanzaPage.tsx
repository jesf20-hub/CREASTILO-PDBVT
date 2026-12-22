import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '@/services/api';
import { Calculator, FileSpreadsheet } from 'lucide-react';

const dinero = (n: number) => (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Balanza de comprobación (ADR-013). El backend ya acumula las cuentas de grupo y aplica la
 * naturaleza de cada cuenta: los saldos se leen "en positivo" y en rojo cuando van al revés.
 * Los totales vienen del backend y cuentan sólo las cuentas de detalle.
 */
export default function BalanzaPage() {
  const [periodoId, setPeriodoId] = useState<number | ''>('');

  const { data: periodos } = useQuery({
    queryKey: ['contable-periodos'],
    queryFn: () => api.get('/contable/periodos').then((r) => r.data),
  });

  const { data: balanza, isLoading, error } = useQuery({
    queryKey: ['contable-balanza', periodoId],
    queryFn: () => api.get(`/contable/balanza/${periodoId}`).then((r) => r.data),
    enabled: !!periodoId,
  });

  const periodoList: any[] = periodos?.data || periodos || [];
  const cuentas: any[] = Array.isArray(balanza?.cuentas) ? balanza.cuentas : [];

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title flex items-center gap-2">
          <Calculator className="w-6 h-6" /> Balanza de Comprobación
        </h1>
      </div>

      <div className="card">
        <div className="flex gap-4 items-end flex-wrap">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Periodo</label>
            <select
              className="input-field w-72"
              value={periodoId}
              onChange={(e) => setPeriodoId(e.target.value ? Number(e.target.value) : '')}
            >
              <option value="">Seleccionar periodo...</option>
              {periodoList.map((p: any) => (
                <option key={p.id} value={p.id}>
                  {p.nombre} ({String(p.fechaInicio).slice(0, 10)} / {String(p.fechaFin).slice(0, 10)}){p.estatus === 'CERRADO' ? ' · cerrado' : ''}
                </option>
              ))}
            </select>
          </div>
          {balanza && (
            <span className={balanza.balanceado ? 'badge-success' : 'badge-danger'}>
              {balanza.balanceado ? 'Cuadra' : 'No cuadra'}
            </span>
          )}
        </div>
      </div>

      {!periodoId ? (
        <div className="card text-center py-12 text-gray-400">
          <FileSpreadsheet className="w-16 h-16 mx-auto mb-3 opacity-30" />
          <p>Seleccione un periodo para consultar la balanza de comprobación</p>
        </div>
      ) : isLoading ? (
        <div className="card text-center py-12 text-gray-400">Cargando balanza...</div>
      ) : error ? (
        <div className="card text-center py-12 text-red-500">Error al cargar la balanza de comprobación</div>
      ) : cuentas.length === 0 ? (
        <div className="card text-center py-12 text-gray-400">
          <FileSpreadsheet className="w-16 h-16 mx-auto mb-3 opacity-30" />
          <p>Sin movimientos en este periodo</p>
        </div>
      ) : (
        <div className="card p-0 overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500 w-24">Código</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Nombre</th>
                <th className="text-right px-4 py-3 text-sm font-medium text-gray-500 w-36">Saldo inicial</th>
                <th className="text-right px-4 py-3 text-sm font-medium text-gray-500 w-36">Debe</th>
                <th className="text-right px-4 py-3 text-sm font-medium text-gray-500 w-36">Haber</th>
                <th className="text-right px-4 py-3 text-sm font-medium text-gray-500 w-36">Saldo final</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {cuentas.map((c: any) => {
                const indent = c.nivel ? (c.nivel - 1) * 16 : 0;
                const grupo = !c.esDetalle;
                const ini = Number(c.saldoInicial) || 0;
                const debe = Number(c.debe) || 0;
                const haber = Number(c.haber) || 0;
                const fin = Number(c.saldoFinal) || 0;
                return (
                  <tr key={c.id ?? c.codigo} className={`hover:bg-gray-50 ${grupo ? 'bg-gray-50' : ''}`}>
                    <td className="px-4 py-2 text-sm font-mono" style={{ paddingLeft: `${16 + indent}px` }}>{c.codigo}</td>
                    <td className={`px-4 py-2 text-sm ${grupo ? 'font-semibold text-gray-700' : ''}`}>{c.nombre}</td>
                    <td className={`px-4 py-2 text-sm text-right font-mono ${ini < 0 ? 'text-red-500' : ''}`}>{ini !== 0 ? dinero(ini) : '-'}</td>
                    <td className="px-4 py-2 text-sm text-right font-mono">{debe !== 0 ? dinero(debe) : '-'}</td>
                    <td className="px-4 py-2 text-sm text-right font-mono">{haber !== 0 ? dinero(haber) : '-'}</td>
                    <td className={`px-4 py-2 text-sm text-right font-mono font-medium ${fin < 0 ? 'text-red-500' : ''}`}>{dinero(fin)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-gray-300 bg-gray-100 font-bold">
                <td colSpan={3} className="px-4 py-3 text-sm text-right">Totales (cuentas de detalle):</td>
                <td className="px-4 py-3 text-sm text-right font-mono">{dinero(Number(balanza?.totalDebe) || 0)}</td>
                <td className="px-4 py-3 text-sm text-right font-mono">{dinero(Number(balanza?.totalHaber) || 0)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
