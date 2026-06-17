import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { facturasApi, clientsApi } from '@/services/api';
import { Search, FileText, XCircle, Download } from 'lucide-react';
import toast from 'react-hot-toast';

export default function FacturasPage() {
  const [page, setPage] = useState(1);
  const [clienteId, setClienteId] = useState('');
  const [estatus, setEstatus] = useState('');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [cancelModal, setCancelModal] = useState<{ id: number; motivo: string } | null>(null);
  const queryClient = useQueryClient();

  const { data } = useQuery({
    queryKey: ['facturas', page, clienteId, estatus, fechaInicio, fechaFin],
    queryFn: () => facturasApi.list({ page, limit: 20, clienteId: clienteId || undefined, estatus: estatus || undefined, fechaInicio: fechaInicio || undefined, fechaFin: fechaFin || undefined }).then((r) => r.data),
  });

  const { data: clients } = useQuery({
    queryKey: ['clients-facturas'],
    queryFn: () => clientsApi.list({ limit: 200 }).then((r) => r.data),
  });

  const cancelMutation = useMutation({
    mutationFn: ({ id, motivo }: { id: number; motivo: string }) => facturasApi.cancelar(id, { motivo }),
    onSuccess: () => { toast.success('Factura cancelada'); setCancelModal(null); queryClient.invalidateQueries({ queryKey: ['facturas'] }); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const handleExportCSV = async () => {
    try {
      const res = await facturasApi.list({ limit: 10000, clienteId: clienteId || undefined, estatus: estatus || undefined, fechaInicio: fechaInicio || undefined, fechaFin: fechaFin || undefined });
      const items = res.data?.data || [];
      if (items.length === 0) return toast.error('No hay datos para exportar');
      const headers = ['UUID', 'Serie', 'Folio', 'Cliente', 'RFC', 'Total', 'Estatus', 'Fecha Timbrado'];
      const rows = items.map((f: any) => [
        f.uuid || '',
        f.serie || '',
        f.folio || '',
        f.cliente?.razonSocial || '',
        f.cliente?.rfc || '',
        Number(f.total).toFixed(2),
        f.estatus,
        f.fechaTimbrado ? new Date(f.fechaTimbrado).toISOString() : '',
      ]);
      const csv = [headers.join(','), ...rows.map((r: string[]) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n');
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `facturas_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('CSV exportado');
    } catch { toast.error('Error al exportar'); }
  };

  const handleCancel = () => {
    if (!cancelModal?.motivo) return toast.error('Ingrese el motivo de cancelación');
    cancelMutation.mutate({ id: cancelModal.id, motivo: cancelModal.motivo });
  };

  const estatusBadge = (e: string) => {
    switch (e) {
      case 'VIGENTE': return 'badge-success';
      case 'CANCELADA': return 'badge-danger';
      default: return 'badge-warning';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Consulta de Facturas CFDI</h1>
        <button onClick={handleExportCSV} className="btn-secondary flex items-center gap-2"><Download className="w-4 h-4" /> Exportar CSV</button>
      </div>

      <div className="flex flex-wrap gap-3 items-end">
        <div>
          <label className="block text-xs text-gray-500 mb-1">Cliente</label>
          <select value={clienteId} onChange={(e) => { setClienteId(e.target.value); setPage(1); }} className="input-field w-48">
            <option value="">Todos</option>
            {clients?.data?.map((c: any) => <option key={c.id} value={c.id}>{c.razonSocial || c.nombreComercial}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">Estatus</label>
          <select value={estatus} onChange={(e) => { setEstatus(e.target.value); setPage(1); }} className="input-field w-36">
            <option value="">Todos</option>
            <option value="VIGENTE">Vigente</option>
            <option value="CANCELADA">Cancelada</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">Desde</label>
          <input type="date" value={fechaInicio} onChange={(e) => { setFechaInicio(e.target.value); setPage(1); }} className="input-field w-40" />
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">Hasta</label>
          <input type="date" value={fechaFin} onChange={(e) => { setFechaFin(e.target.value); setPage(1); }} className="input-field w-40" />
        </div>
        <button onClick={() => { setClienteId(''); setEstatus(''); setFechaInicio(''); setFechaFin(''); setPage(1); }} className="btn-secondary text-sm">Limpiar filtros</button>
      </div>

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">UUID</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Serie</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Folio</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Cliente</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">RFC</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Total</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Estatus</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Fecha Timbrado</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {data?.data?.length === 0 && (
              <tr><td colSpan={9} className="text-center py-12 text-gray-400"><FileText className="w-12 h-12 mx-auto mb-2 opacity-30" />No hay facturas</td></tr>
            )}
            {data?.data?.map((f: any) => (
              <tr key={f.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 text-xs font-mono text-gray-500 max-w-[180px] truncate" title={f.uuid}>{f.uuid?.slice(0, 18)}...</td>
                <td className="px-4 py-3 text-sm">{f.serie || '-'}</td>
                <td className="px-4 py-3 text-sm font-mono">{f.folio}</td>
                <td className="px-4 py-3 text-sm">{f.cliente?.razonSocial || '-'}</td>
                <td className="px-4 py-3 text-sm font-mono text-gray-500">{f.cliente?.rfc || '-'}</td>
                <td className="px-4 py-3 text-sm text-right font-medium">${Number(f.total).toFixed(2)}</td>
                <td className="px-4 py-3 text-center"><span className={estatusBadge(f.estatus)}>{f.estatus}</span></td>
                <td className="px-4 py-3 text-sm text-right text-gray-500">{f.fechaTimbrado ? new Date(f.fechaTimbrado).toLocaleDateString() : '-'}</td>
                <td className="px-4 py-3 text-center">
                  {f.estatus === 'VIGENTE' && (
                    <button onClick={() => setCancelModal({ id: f.id, motivo: '' })} className="text-xs btn-danger py-1 flex items-center gap-1"><XCircle className="w-3 h-3" /> Cancelar</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data && (
        <div className="flex justify-between text-sm text-gray-500">
          <span>Pág {data.page} de {data.totalPages}</span>
          <div className="flex gap-2">
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="btn-secondary text-sm">Anterior</button>
            <button onClick={() => setPage((p) => p + 1)} disabled={page >= data.totalPages} className="btn-secondary text-sm">Siguiente</button>
          </div>
        </div>
      )}

      {cancelModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setCancelModal(null)}>
          <div className="bg-white rounded-xl p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-4">Cancelar Factura</h3>
            <p className="text-sm text-gray-500 mb-3">Factura ID: {cancelModal.id}</p>
            <label className="block text-sm font-medium text-gray-700 mb-1">Motivo de cancelación</label>
            <textarea
              placeholder="Ej: Error en datos del receptor, factura duplicada..."
              value={cancelModal.motivo}
              onChange={(e) => setCancelModal({ ...cancelModal, motivo: e.target.value })}
              className="input-field"
              rows={3}
            />
            <div className="flex gap-2 mt-4">
              <button onClick={handleCancel} className="btn-danger flex-1" disabled={cancelMutation.isPending}>
                {cancelMutation.isPending ? 'Cancelando...' : 'Confirmar Cancelación'}
              </button>
              <button onClick={() => setCancelModal(null)} className="btn-secondary">Cerrar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
