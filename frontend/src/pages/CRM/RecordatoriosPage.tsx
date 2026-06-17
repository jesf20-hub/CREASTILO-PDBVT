import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import { Plus, X, Bell, BellOff, Check, Clock, User, Target, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';

const ENTIDAD_ICONS: Record<string, any> = {
  CLIENTE: User,
  OPORTUNIDAD: Target,
};

const ENTIDAD_LABELS: Record<string, string> = {
  CLIENTE: 'Cliente',
  OPORTUNIDAD: 'Oportunidad',
};

export default function RecordatoriosPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [page, setPage] = useState(1);

  const [form, setForm] = useState({
    entidadTipo: 'CLIENTE',
    entidadId: '',
    mensaje: '',
    fechaRecordatorio: '',
  });

  const { data, isLoading } = useQuery({
    queryKey: ['crm', 'recordatorios', page],
    queryFn: () =>
      api.get('/crm/recordatorios', { params: { page, limit: 50 } }).then((r) => r.data),
  });

  const createMutation = useMutation({
    mutationFn: (data: any) => api.post('/crm/recordatorios', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['crm', 'recordatorios'] });
      toast.success('Recordatorio creado');
      setShowModal(false);
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al crear'),
  });

  const completeMutation = useMutation({
    mutationFn: (id: number) => api.post(`/crm/recordatorios/${id}/completar`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['crm', 'recordatorios'] });
      toast.success('Recordatorio completado');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error'),
  });

  const openCreate = () => {
    setForm({ entidadTipo: 'CLIENTE', entidadId: '', mensaje: '', fechaRecordatorio: '' });
    setShowModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate({
      entidadTipo: form.entidadTipo,
      entidadId: Number(form.entidadId),
      mensaje: form.mensaje,
      fechaRecordatorio: new Date(form.fechaRecordatorio).toISOString(),
    });
  };

  const recordatorios = data?.data || [];
  const ahora = new Date();

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title flex items-center gap-2">
          <Bell className="w-6 h-6" /> Recordatorios
        </h1>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2">
          <Plus className="w-4 h-4" /> Nuevo Recordatorio
        </button>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="card animate-pulse">
              <div className="flex gap-3">
                <div className="w-10 h-10 bg-gray-200 rounded-full" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 bg-gray-200 rounded w-1/3" />
                  <div className="h-3 bg-gray-200 rounded w-3/4" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : recordatorios.length === 0 ? (
        <div className="card text-center py-12 text-gray-400">
          <BellOff className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p>Sin recordatorios pendientes</p>
        </div>
      ) : (
        <div className="space-y-3">
          {recordatorios.map((r: any) => {
            const EntidadIcon = ENTIDAD_ICONS[r.entidadTipo] || Target;
            const fecha = new Date(r.fechaRecordatorio);
            const vencido = fecha < ahora && !r.completado;
            return (
              <div
                key={r.id}
                className={`card flex items-start gap-4 ${r.completado ? 'opacity-60' : ''} ${vencido ? 'border-l-4 border-l-red-500' : ''}`}
              >
                <div className={`p-2 rounded-full flex-shrink-0 ${vencido ? 'bg-red-100 text-red-600' : r.completado ? 'bg-gray-100 text-gray-400' : 'bg-amber-100 text-amber-600'}`}>
                  {r.completado ? <Check className="w-5 h-5" /> : <Clock className="w-5 h-5" />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${r.completado ? 'bg-gray-100 text-gray-500' : 'bg-amber-100 text-amber-700'}`}>
                      {r.completado ? 'Completado' : vencido ? 'Vencido' : 'Pendiente'}
                    </span>
                    <span className="text-xs text-gray-400 flex items-center gap-1">
                      <EntidadIcon className="w-3 h-3" />
                      {ENTIDAD_LABELS[r.entidadTipo] || r.entidadTipo} #{r.entidadId}
                    </span>
                  </div>
                  <p className="text-sm text-gray-900">{r.mensaje}</p>
                  <p className="text-xs text-gray-500 mt-1">
                    Programado: {fecha.toLocaleString('es-MX')}
                  </p>
                  {r.completadoEn && (
                    <p className="text-xs text-green-600 mt-0.5">
                      Completado: {new Date(r.completadoEn).toLocaleString('es-MX')}
                    </p>
                  )}
                </div>
                {!r.completado && (
                  <button
                    onClick={() => completeMutation.mutate(r.id)}
                    disabled={completeMutation.isPending}
                    className="flex-shrink-0 text-sm text-green-600 hover:text-green-800 flex items-center gap-1 px-3 py-1.5 rounded-lg hover:bg-green-50 transition-colors"
                  >
                    <Check className="w-4 h-4" /> Completar
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {data && data.totalPages > 1 && (
        <div className="flex justify-between text-sm text-gray-500">
          <span>Pág {data.page} de {data.totalPages}</span>
          <div className="flex gap-2">
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="btn-secondary text-sm">Anterior</button>
            <button onClick={() => setPage((p) => p + 1)} disabled={page >= data.totalPages} className="btn-secondary text-sm">Siguiente</button>
          </div>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 overflow-y-auto py-8">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg p-6 mx-4">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold">Nuevo Recordatorio</h2>
              <button onClick={() => setShowModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Tipo de Entidad *</label>
                <select className="input-field" value={form.entidadTipo} onChange={(e) => setForm({ ...form, entidadTipo: e.target.value })}>
                  <option value="CLIENTE">Cliente</option>
                  <option value="OPORTUNIDAD">Oportunidad</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">ID Entidad *</label>
                <input type="number" className="input-field" required value={form.entidadId} onChange={(e) => setForm({ ...form, entidadId: e.target.value })} placeholder="Ej: 1" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Mensaje *</label>
                <textarea className="input-field" rows={3} required value={form.mensaje} onChange={(e) => setForm({ ...form, mensaje: e.target.value })} placeholder="Recordar seguimiento..." />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Fecha y Hora *</label>
                <input type="datetime-local" className="input-field" required value={form.fechaRecordatorio} onChange={(e) => setForm({ ...form, fechaRecordatorio: e.target.value })} />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="btn-secondary">Cancelar</button>
                <button type="submit" className="btn-primary" disabled={createMutation.isPending}>
                  Crear Recordatorio
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
