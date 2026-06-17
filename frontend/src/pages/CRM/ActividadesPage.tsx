import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api, { clientsApi } from '@/services/api';
import { Plus, X, Phone, Mail, FileText, Users, Calendar, Clock, MessageSquare, Eye } from 'lucide-react';
import toast from 'react-hot-toast';

const TIPO_ICONS: Record<string, any> = {
  LLAMADA: Phone,
  VISITA: Eye,
  EMAIL: Mail,
  NOTA: FileText,
  REUNION: Users,
};

const TIPO_COLORS: Record<string, string> = {
  LLAMADA: 'bg-blue-100 text-blue-700',
  VISITA: 'bg-purple-100 text-purple-700',
  EMAIL: 'bg-yellow-100 text-yellow-700',
  NOTA: 'bg-gray-100 text-gray-700',
  REUNION: 'bg-green-100 text-green-700',
};

export default function ActividadesPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [filters, setFilters] = useState({ clienteId: '', oportunidadId: '', tipo: '' });
  const [page, setPage] = useState(1);

  const [form, setForm] = useState({
    tipo: 'LLAMADA',
    asunto: '',
    descripcion: '',
    duracionMinutos: 0,
    clienteId: '',
    oportunidadId: '',
  });

  const { data, isLoading } = useQuery({
    queryKey: ['crm', 'actividades', filters, page],
    queryFn: () =>
      api.get('/crm/actividades', {
        params: {
          ...(filters.clienteId && { clienteId: Number(filters.clienteId) }),
          ...(filters.oportunidadId && { oportunidadId: Number(filters.oportunidadId) }),
          ...(filters.tipo && { tipo: filters.tipo }),
          page,
          limit: 50,
        },
      }).then((r) => r.data),
  });

  const { data: clients } = useQuery({
    queryKey: ['clients', 'all'],
    queryFn: () => clientsApi.list({ limit: 200 }).then((r) => r.data),
  });

  const { data: oportunidades } = useQuery({
    queryKey: ['crm', 'oportunidades', 'list'],
    queryFn: () => api.get('/crm/oportunidades', { params: { limit: 200 } }).then((r) => r.data),
  });

  const createMutation = useMutation({
    mutationFn: (data: any) => api.post('/crm/actividades', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['crm', 'actividades'] });
      toast.success('Actividad registrada');
      setShowModal(false);
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al crear'),
  });

  const openCreate = () => {
    setForm({ tipo: 'LLAMADA', asunto: '', descripcion: '', duracionMinutos: 0, clienteId: '', oportunidadId: '' });
    setShowModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate({
      tipo: form.tipo,
      asunto: form.asunto,
      descripcion: form.descripcion,
      duracionMinutos: Number(form.duracionMinutos),
      clienteId: form.clienteId ? Number(form.clienteId) : undefined,
      oportunidadId: form.oportunidadId ? Number(form.oportunidadId) : undefined,
    });
  };

  const clearFilters = () => setFilters({ clienteId: '', oportunidadId: '', tipo: '' });

  const actividades = data?.data || [];
  const Icon = TIPO_ICONS.LLAMADA;

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title flex items-center gap-2">
          <Calendar className="w-6 h-6" /> Actividades CRM
        </h1>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2">
          <Plus className="w-4 h-4" /> Nueva Actividad
        </button>
      </div>

      <div className="card">
        <div className="flex flex-wrap gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Cliente</label>
            <select className="input-field text-sm min-w-[180px]" value={filters.clienteId} onChange={(e) => { setFilters({ ...filters, clienteId: e.target.value }); setPage(1); }}>
              <option value="">Todos</option>
              {(clients?.data || []).map((c: any) => (
                <option key={c.id} value={c.id}>{c.razonSocial || c.nombreComercial || c.codigo}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Oportunidad</label>
            <select className="input-field text-sm min-w-[180px]" value={filters.oportunidadId} onChange={(e) => { setFilters({ ...filters, oportunidadId: e.target.value }); setPage(1); }}>
              <option value="">Todas</option>
              {(oportunidades?.data || []).map((o: any) => (
                <option key={o.id} value={o.id}>{o.nombre}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Tipo</label>
            <select className="input-field text-sm min-w-[140px]" value={filters.tipo} onChange={(e) => { setFilters({ ...filters, tipo: e.target.value }); setPage(1); }}>
              <option value="">Todos</option>
              <option value="LLAMADA">Llamada</option>
              <option value="VISITA">Visita</option>
              <option value="EMAIL">Email</option>
              <option value="NOTA">Nota</option>
              <option value="REUNION">Reunión</option>
            </select>
          </div>
          {(filters.clienteId || filters.oportunidadId || filters.tipo) && (
            <button onClick={clearFilters} className="text-sm text-primary-600 hover:underline mb-0.5">Limpiar filtros</button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="card animate-pulse">
              <div className="flex gap-4">
                <div className="w-10 h-10 bg-gray-200 rounded-full" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 bg-gray-200 rounded w-1/3" />
                  <div className="h-3 bg-gray-200 rounded w-1/2" />
                  <div className="h-3 bg-gray-200 rounded w-2/3" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : actividades.length === 0 ? (
        <div className="card text-center py-12 text-gray-400">
          <Calendar className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p>Sin actividades registradas</p>
        </div>
      ) : (
        <div className="relative">
          <div className="absolute left-8 top-8 bottom-8 w-0.5 bg-gray-200" />
          <div className="space-y-6 ml-16">
            {actividades.map((a: any) => {
              const TipoIcon = TIPO_ICONS[a.tipo] || FileText;
              const colorClass = TIPO_COLORS[a.tipo] || 'bg-gray-100 text-gray-700';
              return (
                <div key={a.id} className="relative">
                  <div className={`absolute -left-[3.75rem] top-1 w-8 h-8 rounded-full flex items-center justify-center ${colorClass}`}>
                    <TipoIcon className="w-4 h-4" />
                  </div>
                  <div className="card p-4">
                    <div className="flex justify-between items-start mb-1">
                      <div>
                        <span className={`text-xs px-2 py-0.5 rounded-full ${colorClass}`}>{a.tipo}</span>
                        <span className="ml-2 text-sm text-gray-400">
                          <Clock className="w-3 h-3 inline mr-0.5" />
                          {new Date(a.fecha || a.createdAt).toLocaleString('es-MX')}
                        </span>
                      </div>
                    </div>
                    <h3 className="font-semibold text-gray-900 mt-1">{a.asunto}</h3>
                    {a.descripcion && <p className="text-sm text-gray-600 mt-1">{a.descripcion}</p>}
                    <div className="flex gap-4 mt-2 text-xs text-gray-400">
                      {a.cliente && <span><Users className="w-3 h-3 inline mr-1" />{a.cliente.razonSocial || a.cliente.nombreComercial}</span>}
                      {a.oportunidad && <span><FileText className="w-3 h-3 inline mr-1" />{a.oportunidad.nombre}</span>}
                      {a.usuario && <span>{a.usuario.nombre} {a.usuario.apellidos}</span>}
                      {a.duracionMinutos > 0 && <span>{a.duracionMinutos} min</span>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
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
              <h2 className="text-lg font-semibold">Nueva Actividad</h2>
              <button onClick={() => setShowModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Tipo *</label>
                <select className="input-field" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
                  <option value="LLAMADA">Llamada</option>
                  <option value="VISITA">Visita</option>
                  <option value="EMAIL">Email</option>
                  <option value="NOTA">Nota</option>
                  <option value="REUNION">Reunión</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Asunto *</label>
                <input type="text" className="input-field" required value={form.asunto} onChange={(e) => setForm({ ...form, asunto: e.target.value })} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Descripción</label>
                <textarea className="input-field" rows={3} value={form.descripcion} onChange={(e) => setForm({ ...form, descripcion: e.target.value })} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Duración (minutos)</label>
                <input type="number" className="input-field" value={form.duracionMinutos} onChange={(e) => setForm({ ...form, duracionMinutos: Number(e.target.value) })} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Cliente</label>
                <select className="input-field" value={form.clienteId} onChange={(e) => setForm({ ...form, clienteId: e.target.value })}>
                  <option value="">Seleccionar cliente</option>
                  {(clients?.data || []).map((c: any) => (
                    <option key={c.id} value={c.id}>{c.razonSocial || c.nombreComercial || c.codigo}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Oportunidad</label>
                <select className="input-field" value={form.oportunidadId} onChange={(e) => setForm({ ...form, oportunidadId: e.target.value })}>
                  <option value="">Seleccionar oportunidad</option>
                  {(oportunidades?.data || []).map((o: any) => (
                    <option key={o.id} value={o.id}>{o.nombre}</option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="btn-secondary">Cancelar</button>
                <button type="submit" className="btn-primary" disabled={createMutation.isPending}>
                  Registrar Actividad
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
