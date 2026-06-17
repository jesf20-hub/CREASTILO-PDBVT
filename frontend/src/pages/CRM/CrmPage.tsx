import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api, { clientsApi, usersApi } from '@/services/api';
import {
  Plus, X, ChevronDown, Phone, Mail, FileText, Users, Calendar,
  TrendingUp, DollarSign, Target, CheckCircle, XCircle, MoreHorizontal, MessageSquare,
} from 'lucide-react';
import toast from 'react-hot-toast';

const STAGES = [
  { key: 'PROSPECTO', label: 'Prospecto', color: 'bg-gray-100 border-gray-300' },
  { key: 'CONTACTO_INICIAL', label: 'Contacto Inicial', color: 'bg-blue-50 border-blue-200' },
  { key: 'PROPUESTA_ENVIADA', label: 'Propuesta Enviada', color: 'bg-yellow-50 border-yellow-200' },
  { key: 'NEGOCIACION', label: 'Negociación', color: 'bg-orange-50 border-orange-200' },
  { key: 'CERRADA_GANADA', label: 'Cerrada Ganada', color: 'bg-green-50 border-green-200' },
  { key: 'CERRADA_PERDIDA', label: 'Cerrada Perdida', color: 'bg-red-50 border-red-200' },
];

const STAGE_LABELS: Record<string, string> = {
  PROSPECTO: 'Prospecto',
  CONTACTO_INICIAL: 'Contacto Inicial',
  PROPUESTA_ENVIADA: 'Propuesta Enviada',
  NEGOCIACION: 'Negociación',
  CERRADA_GANADA: 'Cerrada Ganada',
  CERRADA_PERDIDA: 'Cerrada Perdida',
};

function formatCurrency(n: number) {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(n);
}

export default function CrmPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [showActivityModal, setShowActivityModal] = useState(false);
  const [selectedOportunidad, setSelectedOportunidad] = useState<any>(null);
  const [moveDropdownId, setMoveDropdownId] = useState<number | null>(null);

  const [form, setForm] = useState({
    clienteId: '',
    vendedorId: '',
    nombre: '',
    descripcion: '',
    valorEstimado: 0,
    fechaCierreEsperada: '',
  });

  const [activityForm, setActivityForm] = useState({
    tipo: 'LLAMADA',
    asunto: '',
    descripcion: '',
    duracionMinutos: 0,
  });

  const { data: pipeline, isLoading } = useQuery({
    queryKey: ['crm', 'pipeline'],
    queryFn: () => api.get('/crm/pipeline').then((r) => r.data),
  });

  const { data: clients } = useQuery({
    queryKey: ['clients', 'all'],
    queryFn: () => clientsApi.list({ limit: 200 }).then((r) => r.data),
  });

  const { data: users } = useQuery({
    queryKey: ['users', 'all'],
    queryFn: () => usersApi.list({ limit: 200 }).then((r) => r.data),
  });

  const createMutation = useMutation({
    mutationFn: (data: any) => api.post('/crm/oportunidades', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['crm', 'pipeline'] });
      toast.success('Oportunidad creada');
      setShowModal(false);
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al crear'),
  });

  const moveMutation = useMutation({
    mutationFn: ({ id, etapa }: { id: number; etapa: string }) =>
      api.post(`/crm/oportunidades/${id}/mover`, { etapa }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['crm', 'pipeline'] });
      toast.success('Oportunidad movida');
      setMoveDropdownId(null);
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al mover'),
  });

  const createActivityMutation = useMutation({
    mutationFn: (data: any) => api.post('/crm/actividades', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['crm', 'actividades'] });
      toast.success('Actividad registrada');
      setShowActivityModal(false);
      setSelectedOportunidad(null);
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al crear actividad'),
  });

  const closeMutation = useMutation({
    mutationFn: ({ id, etapa }: { id: number; etapa: string }) =>
      api.post(`/crm/oportunidades/${id}/mover`, { etapa }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['crm', 'pipeline'] });
      toast.success('Oportunidad actualizada');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error'),
  });

  const openCreate = () => {
    setForm({ clienteId: '', vendedorId: '', nombre: '', descripcion: '', valorEstimado: 0, fechaCierreEsperada: '' });
    setShowModal(true);
  };

  const openAddActivity = (op: any) => {
    setSelectedOportunidad(op);
    setActivityForm({ tipo: 'LLAMADA', asunto: '', descripcion: '', duracionMinutos: 0 });
    setShowActivityModal(true);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate({
      ...form,
      valorEstimado: Number(form.valorEstimado),
      clienteId: Number(form.clienteId),
      vendedorId: form.vendedorId ? Number(form.vendedorId) : undefined,
    });
  };

  const handleActivitySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createActivityMutation.mutate({
      ...activityForm,
      duracionMinutos: Number(activityForm.duracionMinutos),
      oportunidadId: selectedOportunidad.id,
      clienteId: selectedOportunidad.clienteId,
    });
  };

  const stageData = pipeline || {};
  const allOps: any[] = Object.values(stageData).flat() as any[];
  const totalOportunidades = allOps.length;
  const pipelineValue = allOps.reduce((sum: number, o: any) => sum + Number(o.valorEstimado || 0), 0);
  const ganadas = (stageData['CERRADA_GANADA'] || []).length;
  const perdidas = (stageData['CERRADA_PERDIDA'] || []).length;
  const cerradas = ganadas + perdidas;
  const conversionRate = cerradas > 0 ? Math.round((ganadas / cerradas) * 100) : 0;

  const headerStats = [
    { label: 'Total Oportunidades', value: totalOportunidades, icon: Target, color: 'text-primary-600' },
    { label: 'Pipeline Value', value: formatCurrency(pipelineValue), icon: DollarSign, color: 'text-green-600' },
    { label: 'Tasa Conversión', value: `${conversionRate}%`, icon: TrendingUp, color: 'text-blue-600' },
    { label: 'Cerradas Ganadas', value: ganadas, icon: CheckCircle, color: 'text-emerald-600' },
  ];

  const renderCard = (op: any) => (
    <div key={op.id} className="bg-white rounded-lg shadow-sm border p-3 mb-3 hover:shadow-md transition-shadow">
      <div className="flex justify-between items-start mb-2">
        <h4 className="text-sm font-semibold text-gray-900 truncate flex-1">{op.nombre}</h4>
        <div className="relative">
          <button
            onClick={() => setMoveDropdownId(moveDropdownId === op.id ? null : op.id)}
            className="text-gray-400 hover:text-gray-600 p-1"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
          {moveDropdownId === op.id && (
            <div className="absolute right-0 top-full mt-1 bg-white border rounded-lg shadow-lg z-10 w-48 py-1">
              <div className="px-3 py-1.5 text-xs text-gray-400 font-medium">Mover a</div>
              {STAGES.filter((s) => s.key !== op.etapa).map((s) => (
                <button
                  key={s.key}
                  onClick={() => moveMutation.mutate({ id: op.id, etapa: s.key })}
                  className="w-full text-left px-3 py-1.5 text-sm hover:bg-gray-50"
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <p className="text-xs text-gray-500 mb-1">{op.cliente?.razonSocial || op.cliente?.nombreComercial || `Cliente #${op.clienteId}`}</p>
      <div className="flex justify-between items-center">
        <span className="text-sm font-medium text-primary-600">{formatCurrency(Number(op.valorEstimado))}</span>
        <span className="text-xs text-gray-400">
          {op.updatedAt ? new Date(op.updatedAt).toLocaleDateString('es-MX') : ''}
        </span>
      </div>
      <div className="flex gap-2 mt-2 pt-2 border-t">
        <button
          onClick={() => openAddActivity(op)}
          className="flex-1 text-xs text-blue-600 hover:text-blue-800 flex items-center justify-center gap-1"
        >
          <MessageSquare className="w-3 h-3" /> Actividad
        </button>
        {op.etapa !== 'CERRADA_GANADA' && op.etapa !== 'CERRADA_PERDIDA' && (
          <>
            <button
              onClick={() => closeMutation.mutate({ id: op.id, etapa: 'CERRADA_GANADA' })}
              className="flex-1 text-xs text-green-600 hover:text-green-800 flex items-center justify-center gap-1"
            >
              <CheckCircle className="w-3 h-3" /> Ganada
            </button>
            <button
              onClick={() => closeMutation.mutate({ id: op.id, etapa: 'CERRADA_PERDIDA' })}
              className="flex-1 text-xs text-red-600 hover:text-red-800 flex items-center justify-center gap-1"
            >
              <XCircle className="w-3 h-3" /> Perdida
            </button>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title flex items-center gap-2">
          <Target className="w-6 h-6" /> CRM - Pipeline
        </h1>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2">
          <Plus className="w-4 h-4" /> Nueva Oportunidad
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {headerStats.map((s) => (
          <div key={s.label} className="card flex items-center gap-3">
            <div className={`${s.color} bg-gray-50 p-2 rounded-lg`}>
              <s.icon className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-gray-500">{s.label}</p>
              <p className="text-lg font-bold text-gray-900">{s.value}</p>
            </div>
          </div>
        ))}
      </div>

      {isLoading ? (
        <div className="grid grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="bg-gray-100 rounded-lg animate-pulse h-96" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4 overflow-x-auto">
          {STAGES.map((stage) => {
            const ops = stageData[stage.key] || [];
            const count = ops.length;
            const value = ops.reduce((s: number, o: any) => s + Number(o.valorEstimado || 0), 0);
            return (
              <div key={stage.key} className={`rounded-lg ${stage.color} border min-h-[400px] flex flex-col`}>
                <div className="px-3 py-2 border-b border-white/20">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-semibold text-gray-700">{stage.label}</span>
                    <span className="text-xs text-gray-500 bg-white/60 px-1.5 py-0.5 rounded">{count}</span>
                  </div>
                  <p className="text-xs text-gray-500 mt-0.5">{formatCurrency(value)}</p>
                </div>
                <div className="flex-1 p-2 overflow-y-auto">
                  {ops.map(renderCard)}
                  {ops.length === 0 && (
                    <div className="flex items-center justify-center h-full text-xs text-gray-400 py-8">
                      Sin oportunidades
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 overflow-y-auto py-8">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg p-6 mx-4">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold">Nueva Oportunidad</h2>
              <button onClick={() => setShowModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Cliente *</label>
                <select
                  className="input-field"
                  required
                  value={form.clienteId}
                  onChange={(e) => setForm({ ...form, clienteId: e.target.value })}
                >
                  <option value="">Seleccionar cliente</option>
                  {(clients?.data || []).map((c: any) => (
                    <option key={c.id} value={c.id}>{c.razonSocial || c.nombreComercial || c.codigo}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Vendedor</label>
                <select
                  className="input-field"
                  value={form.vendedorId}
                  onChange={(e) => setForm({ ...form, vendedorId: e.target.value })}
                >
                  <option value="">Seleccionar vendedor</option>
                  {(users?.data || []).map((u: any) => (
                    <option key={u.id} value={u.id}>{u.nombre} {u.apellidos}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Nombre *</label>
                <input type="text" className="input-field" required value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Descripción</label>
                <textarea className="input-field" rows={2} value={form.descripcion} onChange={(e) => setForm({ ...form, descripcion: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Valor Estimado</label>
                  <input type="number" step="0.01" className="input-field" value={form.valorEstimado} onChange={(e) => setForm({ ...form, valorEstimado: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Fecha Cierre Esperada</label>
                  <input type="date" className="input-field" value={form.fechaCierreEsperada} onChange={(e) => setForm({ ...form, fechaCierreEsperada: e.target.value })} />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="btn-secondary">Cancelar</button>
                <button type="submit" className="btn-primary" disabled={createMutation.isPending}>
                  Crear Oportunidad
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showActivityModal && selectedOportunidad && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 overflow-y-auto py-8">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg p-6 mx-4">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold">Nueva Actividad - {selectedOportunidad.nombre}</h2>
              <button onClick={() => { setShowActivityModal(false); setSelectedOportunidad(null); }} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleActivitySubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Tipo *</label>
                <select className="input-field" value={activityForm.tipo} onChange={(e) => setActivityForm({ ...activityForm, tipo: e.target.value })}>
                  <option value="LLAMADA">Llamada</option>
                  <option value="VISITA">Visita</option>
                  <option value="EMAIL">Email</option>
                  <option value="NOTA">Nota</option>
                  <option value="REUNION">Reunión</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Asunto *</label>
                <input type="text" className="input-field" required value={activityForm.asunto} onChange={(e) => setActivityForm({ ...activityForm, asunto: e.target.value })} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Descripción</label>
                <textarea className="input-field" rows={3} value={activityForm.descripcion} onChange={(e) => setActivityForm({ ...activityForm, descripcion: e.target.value })} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Duración (min)</label>
                <input type="number" className="input-field" value={activityForm.duracionMinutos} onChange={(e) => setActivityForm({ ...activityForm, duracionMinutos: Number(e.target.value) })} />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => { setShowActivityModal(false); setSelectedOportunidad(null); }} className="btn-secondary">Cancelar</button>
                <button type="submit" className="btn-primary" disabled={createActivityMutation.isPending}>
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
