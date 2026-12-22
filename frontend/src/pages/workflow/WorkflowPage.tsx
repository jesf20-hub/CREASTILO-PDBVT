import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import { Play, X, Plus, Workflow, Trash2, Power, PowerOff } from 'lucide-react';
import toast from 'react-hot-toast';

const workflowApi = {
  instances: () => api.get('/workflow/instances'),
  execute: (id: number) => api.post(`/workflow/execute/${id}`),
  cancel: (id: number) => api.post(`/workflow/cancel/${id}`),
  list: () => api.get('/workflow'),
  create: (data: any) => api.post('/workflow', data),
  setActivo: (id: number, activo: boolean) => api.put(`/workflow/${id}/activo`, { activo }),
  createInstance: (data: any) => api.post('/workflow/instances', data),
};

type Paso = { orden: number; nombre: string; tipoAccion: string };

export default function WorkflowPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'instancias' | 'definiciones'>('instancias');
  const [showCreateWorkflow, setShowCreateWorkflow] = useState(false);
  const [showCreateInstance, setShowCreateInstance] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['workflow-instances'],
    queryFn: () => workflowApi.instances().then((r: any) => r.data),
    refetchInterval: 10000,
  });

  const { data: workflows, isLoading: loadingWorkflows } = useQuery({
    queryKey: ['workflows'],
    queryFn: () => workflowApi.list().then((r: any) => r.data),
  });

  const executeMutation = useMutation({
    mutationFn: (id: number) => workflowApi.execute(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workflow-instances'] });
      toast.success('Paso ejecutado');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al ejecutar'),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: number) => workflowApi.cancel(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workflow-instances'] });
      toast.success('Instancia cancelada');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al cancelar'),
  });

  const toggleActivoMutation = useMutation({
    mutationFn: ({ id, activo }: { id: number; activo: boolean }) => workflowApi.setActivo(id, activo),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workflows'] });
      toast.success('Workflow actualizado');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al actualizar'),
  });

  const createInstanceMutation = useMutation({
    mutationFn: (data: any) => workflowApi.createInstance(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workflow-instances'] });
      toast.success('Instancia creada');
      setShowCreateInstance(false);
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al crear instancia'),
  });

  const instances = Array.isArray(data) ? data : [];
  const workflowDefs = Array.isArray(workflows) ? workflows : [];

  const statusBadge = (estatus: string) => {
    const map: Record<string, string> = {
      en_proceso: 'badge-warning',
      completado: 'badge-info',
      cancelado: 'badge-danger',
    };
    return map[estatus?.toLowerCase()] || 'badge-gray';
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title flex items-center gap-2">
          <Workflow className="w-6 h-6" /> Workflow BPM
        </h1>
        <div className="flex gap-2">
          <button onClick={() => setTab(tab === 'instancias' ? 'definiciones' : 'instancias')} className="btn-secondary text-sm">
            {tab === 'instancias' ? 'Ver definiciones' : 'Ver instancias'}
          </button>
          {tab === 'instancias' ? (
            <button onClick={() => setShowCreateInstance(true)} className="btn-primary flex items-center gap-2">
              <Plus className="w-4 h-4" /> Nueva Instancia
            </button>
          ) : (
            <button onClick={() => setShowCreateWorkflow(true)} className="btn-primary flex items-center gap-2">
              <Plus className="w-4 h-4" /> Nuevo Workflow
            </button>
          )}
        </div>
      </div>

      {tab === 'instancias' ? (
        <div className="card p-0 overflow-hidden">
          <table className="w-full">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">ID</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Workflow</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Paso Actual</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Estatus</th>
                <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading ? (
                <tr><td colSpan={5} className="text-center py-8 text-gray-400">Cargando...</td></tr>
              ) : instances.length > 0 ? (
                instances.map((inst: any) => (
                  <tr key={inst.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm font-mono">#{inst.id}</td>
                    <td className="px-4 py-3 text-sm font-medium">{inst.workflow?.nombre || '-'}</td>
                    <td className="px-4 py-3 text-sm">{inst.pasoActual?.nombre || '-'}</td>
                    <td className="px-4 py-3">
                      <span className={statusBadge(inst.estatus)}>{inst.estatus || '-'}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-center gap-2">
                        <button
                          onClick={() => executeMutation.mutate(inst.id)}
                          disabled={executeMutation.isPending || inst.estatus === 'CANCELADO' || inst.estatus === 'COMPLETADO'}
                          className="btn-primary flex items-center gap-1 text-xs px-3 py-1"
                        >
                          <Play className="w-3 h-3" /> Ejecutar
                        </button>
                        <button
                          onClick={() => { if (confirm('Cancelar instancia?')) cancelMutation.mutate(inst.id); }}
                          disabled={cancelMutation.isPending || inst.estatus === 'CANCELADO'}
                          className="btn-danger flex items-center gap-1 text-xs px-3 py-1"
                        >
                          <X className="w-3 h-3" /> Cancelar
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr><td colSpan={5} className="text-center py-8 text-gray-400">No hay instancias registradas</td></tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card p-0 overflow-hidden">
          <table className="w-full">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Nombre</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Descripción</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Pasos</th>
                <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {loadingWorkflows ? (
                <tr><td colSpan={4} className="text-center py-8 text-gray-400">Cargando...</td></tr>
              ) : workflowDefs.length > 0 ? (
                workflowDefs.map((wf: any) => (
                  <tr key={wf.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm font-medium">{wf.nombre}</td>
                    <td className="px-4 py-3 text-sm text-gray-500">{wf.descripcion}</td>
                    <td className="px-4 py-3 text-sm">{(wf.pasos || []).map((p: any) => p.nombre).join(' → ')}</td>
                    <td className="px-4 py-3 text-center">
                      <button
                        onClick={() => toggleActivoMutation.mutate({ id: wf.id, activo: !wf.activo })}
                        className={`flex items-center gap-1 text-xs px-3 py-1 mx-auto ${wf.activo ? 'btn-secondary' : 'btn-primary'}`}
                      >
                        {wf.activo ? <><PowerOff className="w-3 h-3" /> Desactivar</> : <><Power className="w-3 h-3" /> Activar</>}
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr><td colSpan={4} className="text-center py-8 text-gray-400">No hay workflows definidos</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {showCreateWorkflow && (
        <CreateWorkflowModal
          onClose={() => setShowCreateWorkflow(false)}
          onSuccess={() => { setShowCreateWorkflow(false); queryClient.invalidateQueries({ queryKey: ['workflows'] }); }}
        />
      )}

      {showCreateInstance && (
        <CreateInstanceModal
          workflows={workflowDefs}
          onClose={() => setShowCreateInstance(false)}
          onCreate={(data) => createInstanceMutation.mutate(data)}
          loading={createInstanceMutation.isPending}
        />
      )}
    </div>
  );
}

function CreateWorkflowModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  const [nombre, setNombre] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [pasos, setPasos] = useState<Paso[]>([{ orden: 1, nombre: '', tipoAccion: '' }]);
  const [loading, setLoading] = useState(false);

  const addPaso = () => setPasos([...pasos, { orden: pasos.length + 1, nombre: '', tipoAccion: '' }]);
  const removePaso = (idx: number) => setPasos(pasos.filter((_, i) => i !== idx).map((p, i) => ({ ...p, orden: i + 1 })));
  const updatePaso = (idx: number, field: keyof Paso, value: string) => {
    setPasos(pasos.map((p, i) => (i === idx ? { ...p, [field]: field === 'orden' ? Number(value) : value } : p)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim()) return toast.error('El nombre es requerido');
    if (pasos.some((p) => !p.nombre.trim() || !p.tipoAccion.trim())) return toast.error('Todos los pasos necesitan nombre y tipo de acción');
    setLoading(true);
    try {
      await workflowApi.create({ nombre, descripcion, pasos });
      toast.success('Workflow creado');
      onSuccess();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Error al crear workflow');
    } finally { setLoading(false); }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-lg font-semibold mb-4 dark:text-white">Nuevo Workflow</h3>
        <form onSubmit={handleSubmit} className="space-y-4">
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre (ej. Aprobación de Devolución)" className="input-field" autoFocus />
          <textarea value={descripcion} onChange={(e) => setDescripcion(e.target.value)} placeholder="Descripción" className="input-field" rows={2} />

          <div>
            <div className="flex justify-between items-center mb-2">
              <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Pasos (en orden)</label>
              <button type="button" onClick={addPaso} className="text-sm text-primary-600 hover:text-primary-800">+ Agregar paso</button>
            </div>
            <div className="space-y-2">
              {pasos.map((p, idx) => (
                <div key={idx} className="flex gap-2 items-center">
                  <span className="text-xs text-gray-400 w-5">{p.orden}</span>
                  <input value={p.nombre} onChange={(e) => updatePaso(idx, 'nombre', e.target.value)} placeholder="Nombre del paso" className="input-field text-sm flex-1" />
                  <input value={p.tipoAccion} onChange={(e) => updatePaso(idx, 'tipoAccion', e.target.value)} placeholder="Tipo de acción" className="input-field text-sm flex-1" />
                  {pasos.length > 1 && (
                    <button type="button" onClick={() => removePaso(idx)} className="text-red-500 hover:text-red-700"><Trash2 className="w-4 h-4" /></button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="flex gap-2 pt-2">
            <button type="submit" disabled={loading} className="btn-primary flex-1">{loading ? 'Creando...' : 'Crear Workflow'}</button>
            <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancelar</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CreateInstanceModal({ workflows, onClose, onCreate, loading }: { workflows: any[]; onClose: () => void; onCreate: (data: any) => void; loading: boolean }) {
  const [workflowId, setWorkflowId] = useState('');
  const [entidadTipo, setEntidadTipo] = useState('');
  const [entidadId, setEntidadId] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!workflowId || !entidadTipo.trim() || !entidadId) return toast.error('Complete todos los campos');
    onCreate({ workflowId: Number(workflowId), entidadTipo, entidadId: Number(entidadId) });
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-lg font-semibold mb-4 dark:text-white">Nueva Instancia de Workflow</h3>
        <form onSubmit={handleSubmit} className="space-y-4">
          <select value={workflowId} onChange={(e) => setWorkflowId(e.target.value)} className="input-field">
            <option value="">Selecciona un workflow...</option>
            {workflows.map((wf: any) => <option key={wf.id} value={wf.id}>{wf.nombre}</option>)}
          </select>
          <input value={entidadTipo} onChange={(e) => setEntidadTipo(e.target.value)} placeholder="Tipo de entidad (ej. OrdenCompra)" className="input-field" />
          <input value={entidadId} onChange={(e) => setEntidadId(e.target.value)} placeholder="ID de la entidad" type="number" className="input-field" />
          <div className="flex gap-2">
            <button type="submit" disabled={loading} className="btn-primary flex-1">{loading ? 'Creando...' : 'Crear Instancia'}</button>
            <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancelar</button>
          </div>
        </form>
      </div>
    </div>
  );
}
