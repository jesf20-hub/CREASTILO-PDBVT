import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { accountsReceivableApi } from '@/services/api';
import toast from 'react-hot-toast';
import ExportButton from '@/components/ui/ExportButton';

export default function AccountsReceivablePage() {
  const [page, setPage] = useState(1);
  const [payCuentaId, setPayCuentaId] = useState<number | null>(null);
  const [payMonto, setPayMonto] = useState('');
  const [payMetodo, setPayMetodo] = useState('EFECTIVO');
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['accounts-receivable', page],
    queryFn: () => accountsReceivableApi.list({ page, limit: 20 }).then((r) => r.data),
  });

  const payMutation = useMutation({
    mutationFn: (d: any) => accountsReceivableApi.registerPayment(d),
    onSuccess: () => { toast.success('Abono registrado'); setPayCuentaId(null); setPayMonto(''); queryClient.invalidateQueries({ queryKey: ['accounts-receivable'] }); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Cuentas por Cobrar</h1>
        <ExportButton endpoint="accounts-receivable" filename="cuentas-por-cobrar" />
      </div>
      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Cliente</th><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">RFC</th><th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Vto</th><th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Original</th><th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Saldo</th><th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Estatus</th><th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acción</th></tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? <tr><td colSpan={7} className="text-center py-8 text-gray-400">Cargando...</td></tr> :
             data?.data?.length === 0 ? <tr><td colSpan={7} className="text-center py-8 text-gray-400">Sin cuentas pendientes</td></tr> :
             data?.data?.map((cc: any) => (
              <tr key={cc.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 text-sm">{cc.cliente?.razonSocial}</td>
                <td className="px-4 py-3 text-sm font-mono text-gray-500">{cc.cliente?.rfc}</td>
                <td className="px-4 py-3 text-sm text-center">{new Date(cc.fechaVencimiento).toLocaleDateString()}</td>
                <td className="px-4 py-3 text-sm text-right">${Number(cc.montoOriginal).toFixed(2)}</td>
                <td className="px-4 py-3 text-sm text-right font-bold">${Number(cc.saldoPendiente).toFixed(2)}</td>
                <td className="px-4 py-3 text-center"><span className={cc.estatus === 'VENCIDA' ? 'badge-danger' : cc.estatus === 'PAGADA_TOTAL' ? 'badge-success' : 'badge-warning'}>{cc.estatus}</span></td>
                <td className="px-4 py-3 text-center">
                  {cc.estatus !== 'PAGADA_TOTAL' && (
                    <button onClick={() => { setPayCuentaId(cc.id); setPayMonto(String(cc.saldoPendiente)); }} className="text-xs btn-primary py-1">Abonar</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data && <div className="flex justify-between text-sm text-gray-500"><span>Pág {data.page} de {data.totalPages}</span><div className="flex gap-2">
        <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="btn-secondary text-sm">Anterior</button>
        <button onClick={() => setPage((p) => p + 1)} disabled={page >= data.totalPages} className="btn-secondary text-sm">Siguiente</button>
      </div></div>}

      {payCuentaId && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setPayCuentaId(null)}>
          <div className="bg-white rounded-xl p-6 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-4">Registrar Abono</h3>
            <div className="space-y-3">
              <input type="number" step="0.01" min="0.01" placeholder="Monto" value={payMonto} onChange={(e) => setPayMonto(e.target.value)} className="input-field" />
              <select value={payMetodo} onChange={(e) => setPayMetodo(e.target.value)} className="input-field">
                <option value="EFECTIVO">Efectivo</option><option value="TARJETA">Tarjeta</option><option value="TRANSFERENCIA">Transferencia</option>
              </select>
              <button onClick={() => payMutation.mutate({ cuentaId: payCuentaId, monto: parseFloat(payMonto), metodoPago: payMetodo })} className="btn-primary w-full" disabled={payMutation.isPending}>{payMutation.isPending ? 'Procesando...' : 'Registrar Abono'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
