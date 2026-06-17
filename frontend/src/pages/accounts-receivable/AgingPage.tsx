import { useQuery } from '@tanstack/react-query';
import { accountsReceivableApi } from '@/services/api';

const buckets = [
  { key: 'POR_VENCER', label: 'Por Vencer', color: 'badge-success' },
  { key: '1_30', label: '1 - 30 días', color: 'badge-warning' },
  { key: '31_60', label: '31 - 60 días', color: 'badge-warning' },
  { key: '61_90', label: '61 - 90 días', color: 'badge-danger' },
  { key: 'MAS_90', label: 'Más de 90 días', color: 'badge-danger' },
];

export default function AgingPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['cxc-aging'],
    queryFn: () => accountsReceivableApi.aging().then((r) => r.data),
  });

  const totals = buckets.reduce(
    (acc, b) => {
      acc[b.key] = (data || []).filter((c: any) => c.bucket === b.key).reduce((s: number, c: any) => s + c.saldo, 0);
      return acc;
    },
    {} as Record<string, number>,
  );

  return (
    <div className="space-y-6">
      <h1 className="page-title">Antigüedad de Saldos - CxC</h1>

      {isLoading ? <p className="text-gray-400">Cargando...</p> : (
        <>
          <div className="grid grid-cols-5 gap-4">
            {buckets.map((b) => (
              <div key={b.key} className="card text-center">
                <p className="text-sm text-gray-500">{b.label}</p>
                <p className="text-2xl font-bold">${(totals[b.key] || 0).toFixed(2)}</p>
                <p className="text-xs text-gray-400">{data?.filter((c: any) => c.bucket === b.key).length} cuentas</p>
              </div>
            ))}
          </div>

          <div className="card p-0 overflow-hidden">
            <table className="w-full">
              <thead className="bg-gray-50 border-b">
                <tr>
                  <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Cliente</th>
                  <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Antigüedad</th>
                  <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Rango</th>
                  <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Vencimiento</th>
                  <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Saldo</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data?.length === 0 ? (
                  <tr><td colSpan={5} className="text-center py-8 text-gray-400">Sin cuentas pendientes</td></tr>
                ) : data?.map((c: any) => (
                  <tr key={c.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm">{c.cliente?.razonSocial} <span className="text-gray-400 text-xs">({c.cliente?.codigo})</span></td>
                    <td className="px-4 py-3 text-sm text-center">{c.daysOverdue > 0 ? `${c.daysOverdue} días` : '-'}</td>
                    <td className="px-4 py-3 text-center">
                      <span className={buckets.find((b) => b.key === c.bucket)?.color || 'badge-gray'}>
                        {buckets.find((b) => b.key === c.bucket)?.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm text-right">{new Date(c.fechaVencimiento).toLocaleDateString()}</td>
                    <td className="px-4 py-3 text-sm text-right font-bold">${c.saldo.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
