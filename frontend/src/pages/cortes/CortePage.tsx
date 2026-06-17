import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { pospdvApi, sucursalesApi } from '@/services/api';
import { Plus, Play, Square } from 'lucide-react';
import toast from 'react-hot-toast';

export default function CortePage() {
  const [page, setPage] = useState(1);
  const [showAbrir, setShowAbrir] = useState(false);
  const [abrirForm, setAbrirForm] = useState({ sucursalId: '', montoInicial: '0' });
  const [cerrarId, setCerrarId] = useState<number | null>(null);
  const [cerrarForm, setCerrarForm] = useState({ montoReal: '0', observaciones: '' });
  const queryClient = useQueryClient();

  const { data } = useQuery({
    queryKey: ['cortes', page],
    queryFn: () => pospdvApi.listCortes({ page, limit: 20 }).then((r) => r.data),
  });

  const { data: sucursales } = useQuery({
    queryKey: ['sucursales'],
    queryFn: () => sucursalesApi.list().then((r) => r.data),
    enabled: showAbrir,
  });

  const abrirMutation = useMutation({
    mutationFn: (d: any) => pospdvApi.openCorte(d),
    onSuccess: () => { toast.success('Corte abierto'); setShowAbrir(false); queryClient.invalidateQueries({ queryKey: ['cortes'] }); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const cerrarMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) => pospdvApi.closeCorte(id, data),
    onSuccess: () => { toast.success('Corte cerrado'); setCerrarId(null); queryClient.invalidateQueries({ queryKey: ['cortes'] }); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const handleAbrir = () => {
    if (!abrirForm.sucursalId) return toast.error('Seleccione sucursal');
    abrirMutation.mutate({ sucursalId: Number(abrirForm.sucursalId), montoInicial: parseFloat(abrirForm.montoInicial) || 0 });
  };

  const handleCerrar = () => {
    if (!cerrarId) return;
    cerrarMutation.mutate({ id: cerrarId, data: { montoReal: parseFloat(cerrarForm.montoReal) || 0, observaciones: cerrarForm.observaciones } });
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Cortes de Caja</h1>
        <button onClick={() => setShowAbrir(true)} className="btn-primary flex items-center gap-2"><Plus className="w-4 h-4" /> Abrir Corte</button>
      </div>

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Sucursal</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Abrió</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Inicial</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Ventas</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Esperado</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Real</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Diferencia</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Estatus</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Fecha</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {data?.data?.map((c: any) => (
              <tr key={c.id} className="hover:bg-gray-50 text-sm">
                <td className="px-4 py-3">{c.sucursal?.nombre}</td>
                <td className="px-4 py-3 text-gray-500">{c.usuario?.nombre} {c.usuario?.apellidos}</td>
                <td className="px-4 py-3 text-right">${Number(c.montoInicial).toFixed(2)}</td>
                <td className="px-4 py-3 text-right">${Number(c.montoTotalVentas).toFixed(2)}</td>
                <td className="px-4 py-3 text-right">${Number(c.montoEsperado).toFixed(2)}</td>
                <td className="px-4 py-3 text-right">${Number(c.montoReal).toFixed(2)}</td>
                <td className={`px-4 py-3 text-right font-medium ${Number(c.diferencia) < 0 ? 'text-red-600' : Number(c.diferencia) > 0 ? 'text-green-600' : ''}`}>
                  ${Number(c.diferencia).toFixed(2)}
                </td>
                <td className="px-4 py-3 text-center">
                  <span className={c.estatus === 'CERRADO' ? 'badge-success' : 'badge-warning'}>{c.estatus}</span>
                </td>
                <td className="px-4 py-3 text-center text-gray-500">{new Date(c.fechaApertura).toLocaleDateString()}</td>
                <td className="px-4 py-3 text-center">
                  {c.estatus === 'ABIERTO' && (
                    <button onClick={() => { setCerrarId(c.id); setCerrarForm({ montoReal: String(Number(c.montoEsperado)), observaciones: '' }); }} className="text-xs btn-primary py-1 flex items-center gap-1 mx-auto">
                      <Square className="w-3 h-3" /> Cerrar
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!data?.data?.length && <p className="text-gray-400 text-center py-4">No hay cortes registrados</p>}

      {data && <div className="flex justify-between text-sm text-gray-500">
        <span>Pág {data.page} de {data.totalPages}</span>
        <div className="flex gap-2">
          <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="btn-secondary text-sm">Anterior</button>
          <button onClick={() => setPage((p) => p + 1)} disabled={page >= data.totalPages} className="btn-secondary text-sm">Siguiente</button>
        </div>
      </div>}

      {showAbrir && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowAbrir(false)}>
          <div className="bg-white rounded-xl p-6 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-4 flex items-center gap-2"><Play className="w-5 h-5 text-green-600" /> Abrir Corte</h3>
            <div className="space-y-3">
              <select value={abrirForm.sucursalId} onChange={(e) => setAbrirForm({ ...abrirForm, sucursalId: e.target.value })} className="input-field">
                <option value="">Seleccionar sucursal</option>
                {sucursales?.map((s: any) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
              </select>
              <input type="number" step="0.01" min="0" placeholder="Monto inicial" value={abrirForm.montoInicial} onChange={(e) => setAbrirForm({ ...abrirForm, montoInicial: e.target.value })} className="input-field" />
              <button onClick={handleAbrir} className="btn-primary w-full" disabled={abrirMutation.isPending}>{abrirMutation.isPending ? 'Abriendo...' : 'Abrir Corte'}</button>
            </div>
          </div>
        </div>
      )}

      {cerrarId && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setCerrarId(null)}>
          <div className="bg-white rounded-xl p-6 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-4 flex items-center gap-2"><Square className="w-5 h-5 text-red-600" /> Cerrar Corte</h3>
            <div className="space-y-3">
              <label className="block text-sm font-medium text-gray-700">Monto real en caja</label>
              <input type="number" step="0.01" min="0" value={cerrarForm.montoReal} onChange={(e) => setCerrarForm({ ...cerrarForm, montoReal: e.target.value })} className="input-field" />
              <label className="block text-sm font-medium text-gray-700">Observaciones (opcional)</label>
              <textarea value={cerrarForm.observaciones} onChange={(e) => setCerrarForm({ ...cerrarForm, observaciones: e.target.value })} className="input-field" rows={3} />
              <button onClick={handleCerrar} className="btn-primary w-full" disabled={cerrarMutation.isPending}>{cerrarMutation.isPending ? 'Cerrando...' : 'Cerrar Corte'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
