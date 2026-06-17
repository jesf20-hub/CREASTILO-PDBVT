import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '@/services/api';
import { Calculator, FileSpreadsheet } from 'lucide-react';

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

  const periodoList = periodos?.data || periodos || [];
  const cuentas = balanza?.cuentas || balanza?.data?.cuentas || balanza?.data || balanza || [];

  const totalDebe = Array.isArray(cuentas) ? cuentas.reduce((s: number, c: any) => s + (Number(c.debe) || 0), 0) : 0;
  const totalHaber = Array.isArray(cuentas) ? cuentas.reduce((s: number, c: any) => s + (Number(c.haber) || 0), 0) : 0;
  const totalSaldo = Array.isArray(cuentas) ? cuentas.reduce((s: number, c: any) => s + (Number(c.saldo) || 0), 0) : 0;

  const getSaldoClass = (cuenta: any) => {
    const saldo = Number(cuenta.saldo) || 0;
    if (cuenta.tipo === 'ACTIVO' || cuenta.tipo === 'COSTO' || cuenta.tipo === 'GASTO') {
      return saldo > 0 ? 'text-gray-900' : 'text-red-500';
    }
    return saldo > 0 ? 'text-red-500' : 'text-gray-900';
  };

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
                <option key={p.id} value={p.id}>{p.nombre} ({p.fechaInicio} / {p.fechaFin})</option>
              ))}
            </select>
          </div>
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
        <div className="card text-center py-12 text-red-500">
          Error al cargar la balanza de comprobación
        </div>
      ) : !Array.isArray(cuentas) || cuentas.length === 0 ? (
        <div className="card text-center py-12 text-gray-400">
          <FileSpreadsheet className="w-16 h-16 mx-auto mb-3 opacity-30" />
          <p>Sin movimientos en este periodo</p>
        </div>
      ) : (
        <div className="card p-0 overflow-hidden">
          <table className="w-full">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500 w-24">Código</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Nombre</th>
                <th className="text-right px-4 py-3 text-sm font-medium text-gray-500 w-36">Debe</th>
                <th className="text-right px-4 py-3 text-sm font-medium text-gray-500 w-36">Haber</th>
                <th className="text-right px-4 py-3 text-sm font-medium text-gray-500 w-36">Saldo</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {cuentas.map((c: any, idx: number) => {
                const debe = Number(c.debe) || 0;
                const haber = Number(c.haber) || 0;
                const saldo = Number(c.saldo) || 0;
                const indent = c.nivel ? (c.nivel - 1) * 16 : 0;

                return (
                  <tr key={c.id || idx} className={`hover:bg-gray-50 ${c.esTotal ? 'bg-gray-100 font-bold' : ''}`}>
                    <td className="px-4 py-3 text-sm font-mono" style={{ paddingLeft: `${16 + indent}px` }}>
                      {c.codigo}
                    </td>
                    <td className={`px-4 py-3 text-sm ${c.esTotal ? 'font-bold' : c.esGrupo ? 'font-semibold text-gray-700' : ''}`}>
                      {c.nombre}
                    </td>
                    <td className="px-4 py-3 text-sm text-right font-mono">
                      {debe !== 0 ? `$${debe.toFixed(2)}` : '-'}
                    </td>
                    <td className="px-4 py-3 text-sm text-right font-mono">
                      {haber !== 0 ? `$${haber.toFixed(2)}` : '-'}
                    </td>
                    <td className={`px-4 py-3 text-sm text-right font-mono font-medium ${c.esTotal ? '' : getSaldoClass(c)}`}>
                      ${saldo.toFixed(2)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-gray-300 bg-gray-100 font-bold">
                <td colSpan={2} className="px-4 py-3 text-sm text-right">Totales:</td>
                <td className="px-4 py-3 text-sm text-right font-mono">${totalDebe.toFixed(2)}</td>
                <td className="px-4 py-3 text-sm text-right font-mono">${totalHaber.toFixed(2)}</td>
                <td className="px-4 py-3 text-sm text-right font-mono">${totalSaldo.toFixed(2)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
