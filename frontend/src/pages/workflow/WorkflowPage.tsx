import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import { Play, X, RotateCw, Plus, Workflow } from 'lucide-react';
import toast from 'react-hot-toast';

const workflowApi = {
  instances: () => api.get('/workflow/instances'),
  execute: (id: number) => api.post(`/workflow/execute/${id}`),
  cancel: (id: number) => api.post(`/workflow/cancel/${id}`),
};

export default function WorkflowPage() {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['workflow-instances'],
    queryFn: () => workflowApi.instances().then((r: any) => r.data),
    refetchInterval: 10000,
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

  const instances = Array.isArray(data) ? data : [];

  const statusBadge = (estatus: string) => {
    const map: Record<string, string> = {
      activo: 'badge-success',
      completado: 'badge-info',
      cancelado: 'badge-danger',
      en_espera: 'badge-warning',
      error: 'badge-danger',
    };
    return map[estatus?.toLowerCase()] || 'badge-gray';
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title flex items-center gap-2">
          <Workflow className="w-6 h-6" /> Workflow BPM
        </h1>
        <button className="btn-primary flex items-center gap-2">
          <Plus className="w-4 h-4" /> Nueva Instancia
        </button>
      </div>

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
                  <td className="px-4 py-3 text-sm">{inst.pasoActual || '-'}</td>
                  <td className="px-4 py-3">
                    <span className={statusBadge(inst.estatus)}>{inst.estatus || '-'}</span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-center gap-2">
                      <button
                        onClick={() => executeMutation.mutate(inst.id)}
                        disabled={executeMutation.isPending || inst.estatus === 'cancelado' || inst.estatus === 'completado'}
                        className="btn-primary flex items-center gap-1 text-xs px-3 py-1"
                      >
                        <Play className="w-3 h-3" /> Ejecutar
                      </button>
                      <button
                        onClick={() => { if (confirm('Cancelar instancia?')) cancelMutation.mutate(inst.id); }}
                        disabled={cancelMutation.isPending || inst.estatus === 'cancelado'}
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
    </div>
  );
}
