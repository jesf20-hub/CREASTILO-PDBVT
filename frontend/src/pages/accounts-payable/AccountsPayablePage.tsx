import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { accountsPayableApi } from '@/services/api';
import toast from 'react-hot-toast';
import ExportButton from '@/components/ui/ExportButton';

export default function AccountsPayablePage() {
  const [page, setPage] = useState(1);
  const [payCuentaId, setPayCuentaId] = useState<number | null>(null);
  const [payMonto, setPayMonto] = useState('');
  const [payMetodo, setPayMetodo] = useState('TRANSFERENCIA');
  const queryClient = useQueryClient();

  const { data } = useQuery({
    queryKey: ['accounts-payable', page],
    queryFn: () => accountsPayableApi.list({ page, limit: 20 }).then((r) => r.data),
  });

  const payMutation = useMutation({
    mutationFn: (d: any) => accountsPayableApi.registerPayment(d),
    onSuccess: () => { toast.success('Pago registrado'); setPayCuentaId(null); queryClient.invalidateQueries({ queryKey: ['accounts-payable'] }); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Cuentas por Pagar</h1>
        <ExportButton endpoint="accounts-payable" filename="cuentas-por-pagar" />
      </div>
      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Proveedor</th><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Factura</th><th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Vto</th><th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Original</th><th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Saldo</th><th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Estatus</th><th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acción</th></tr>
          </thead>
          <tbody className="divide-y">
            {data?.data?.map((cp: any) => (
              <tr key={cp.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 text-sm">{cp.proveedor?.razonSocial}</td>
                <td className="px-4 py-3 text-sm font-mono">{cp.facturaProveedor?.folio || '-'}</td>
                <td className="px-4 py-3 text-sm text-center">{new Date(cp.fechaVencimiento).toLocaleDateString()}</td>
                <td className="px-4 py-3 text-sm text-right">${Number(cp.montoOriginal).toFixed(2)}</td>
                <td className="px-4 py-3 text-sm text-right font-bold">${Number(cp.saldoPendiente).toFixed(2)}</td>
                <td className="px-4 py-3 text-center"><span className={cp.estatus === 'VENCIDA' ? 'badge-danger' : cp.estatus === 'PAGADA_TOTAL' ? 'badge-success' : 'badge-warning'}>{cp.estatus}</span></td>
                <td className="px-4 py-3 text-center">
                  {cp.estatus !== 'PAGADA_TOTAL' && <button onClick={() => { setPayCuentaId(cp.id); setPayMonto(String(cp.saldoPendiente)); }} className="text-xs btn-primary py-1">Pagar</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {payCuentaId && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center" onClick={() => setPayCuentaId(null)}>
          <div className="bg-white rounded-xl p-6 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-4">Registrar Pago</h3>
            <div className="space-y-3">
              <input type="number" step="0.01" value={payMonto} onChange={(e) => setPayMonto(e.target.value)} className="input-field" />
              <select value={payMetodo} onChange={(e) => setPayMetodo(e.target.value)} className="input-field">
                <option value="TRANSFERENCIA">Transferencia</option><option value="EFECTIVO">Efectivo</option><option value="TARJETA">Tarjeta</option>
              </select>
              <button onClick={() => payMutation.mutate({ cuentaId: payCuentaId, monto: parseFloat(payMonto), metodoPago: payMetodo })} className="btn-primary w-full">Registrar Pago</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
