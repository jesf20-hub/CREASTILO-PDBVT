import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { commissionsApi, usersApi } from '@/services/api';
import { Percent, Plus, Edit2, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';

export default function CommissionsPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [configForm, setConfigForm] = useState({
    vendedorId: 0, tipoCalculo: 'PORCENTAJE_VENTA', porcentajeComision: 0,
    aplicaCategoriaId: undefined as number | undefined,
    metaMensual: 0, bonoMeta: 0,
  });

  const { data: pending } = useQuery({
    queryKey: ['commissions-pending'],
    queryFn: () => commissionsApi.pending().then(r => r.data),
  });

  const { data: configs } = useQuery({
    queryKey: ['commissions-config'],
    queryFn: () => commissionsApi.config().then(r => r.data),
  });

  const { data: users } = useQuery({
    queryKey: ['users'],
    queryFn: () => usersApi.list().then(r => r.data),
  });

  const createMutation = useMutation({
    mutationFn: (data: any) => commissionsApi.saveConfig(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['commissions-config'] });
      toast.success('Configuración creada');
      setShowModal(false);
      resetForm();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al crear'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) => commissionsApi.updateConfig(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['commissions-config'] });
      toast.success('Configuración actualizada');
      setShowModal(false);
      setEditing(null);
      resetForm();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al actualizar'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => commissionsApi.removeConfig(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['commissions-config'] });
      toast.success('Configuración eliminada');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al eliminar'),
  });

  const resetForm = () => {
    setConfigForm({
      vendedorId: 0, tipoCalculo: 'PORCENTAJE_VENTA', porcentajeComision: 0,
      aplicaCategoriaId: undefined, metaMensual: 0, bonoMeta: 0,
    });
  };

  const openCreate = () => {
    setEditing(null);
    resetForm();
    setShowModal(true);
  };

  const openEdit = (cfg: any) => {
    setEditing(cfg);
    setConfigForm({
      vendedorId: cfg.vendedorId,
      tipoCalculo: cfg.tipoCalculo,
      porcentajeComision: Number(cfg.porcentajeComision),
      aplicaCategoriaId: cfg.aplicaCategoriaId || undefined,
      metaMensual: Number(cfg.metaMensual || 0),
      bonoMeta: Number(cfg.bonoMeta || 0),
    });
    setShowModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editing) {
      updateMutation.mutate({ id: editing.id, data: configForm });
    } else {
      createMutation.mutate(configForm);
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="page-title">Comisiones de Vendedores</h1>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card">
          <h3 className="font-semibold mb-3 flex items-center gap-2"><Percent className="w-5 h-5 text-primary-500" /> Comisiones Pendientes</h3>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 border-b">
                <tr>
                  <th className="text-left px-3 py-2 text-xs font-medium text-gray-500">Vendedor</th>
                  <th className="text-right px-3 py-2 text-xs font-medium text-gray-500">Venta</th>
                  <th className="text-right px-3 py-2 text-xs font-medium text-gray-500">Comisión</th>
                  <th className="text-center px-3 py-2 text-xs font-medium text-gray-500">Estatus</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {pending?.length === 0 && <tr><td colSpan={4} className="text-center py-4 text-gray-400 text-sm">Sin comisiones pendientes</td></tr>}
                {pending?.map((c: any) => (
                  <tr key={c.id} className="hover:bg-gray-50">
                    <td className="px-3 py-2 text-sm">{c.vendedor?.nombre} {c.vendedor?.apellidos}</td>
                    <td className="px-3 py-2 text-sm text-right">${Number(c.ventaTotal).toFixed(2)}</td>
                    <td className="px-3 py-2 text-sm text-right font-medium">${Number(c.montoComision).toFixed(2)}</td>
                    <td className="px-3 py-2 text-center">
                      <span className={c.estatus === 'PENDIENTE' ? 'badge-warning' : 'badge-success'}>{c.estatus}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="flex justify-between items-center mb-3">
            <h3 className="font-semibold">Configuración de Comisiones</h3>
            <button onClick={openCreate} className="btn-primary text-xs flex items-center gap-1 py-1.5 px-3">
              <Plus className="w-3.5 h-3.5" /> Nueva
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 border-b">
                <tr>
                  <th className="text-left px-3 py-2 text-xs font-medium text-gray-500">Vendedor</th>
                  <th className="text-left px-3 py-2 text-xs font-medium text-gray-500">Tipo</th>
                  <th className="text-right px-3 py-2 text-xs font-medium text-gray-500">% Comisión</th>
                  <th className="text-center px-3 py-2 text-xs font-medium text-gray-500">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {configs?.length === 0 && <tr><td colSpan={4} className="text-center py-4 text-gray-400 text-sm">Sin configuraciones</td></tr>}
                {configs?.map((c: any) => (
                  <tr key={c.id} className="hover:bg-gray-50">
                    <td className="px-3 py-2 text-sm">{c.vendedor?.nombre} {c.vendedor?.apellidos}</td>
                    <td className="px-3 py-2 text-sm">{c.tipoCalculo}</td>
                    <td className="px-3 py-2 text-sm text-right">{Number(c.porcentajeComision).toFixed(2)}%</td>
                    <td className="px-3 py-2 text-center">
                      <div className="flex justify-center gap-2">
                        <button onClick={() => openEdit(c)} className="text-primary-600 hover:text-primary-800" title="Editar">
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button onClick={() => { if (confirm('¿Eliminar esta configuración?')) deleteMutation.mutate(c.id); }} className="text-red-600 hover:text-red-800" title="Eliminar">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 mx-4">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold">{editing ? 'Editar Configuración' : 'Nueva Configuración'}</h2>
              <button onClick={() => { setShowModal(false); setEditing(null); }} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Vendedor</label>
                <select className="input-field" required value={configForm.vendedorId} onChange={(e) => setConfigForm({ ...configForm, vendedorId: Number(e.target.value) })}>
                  <option value={0}>Seleccionar vendedor...</option>
                  {users?.map((u: any) => <option key={u.id} value={u.id}>{u.nombre} {u.apellidos}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Tipo de Cálculo</label>
                <select className="input-field" value={configForm.tipoCalculo} onChange={(e) => setConfigForm({ ...configForm, tipoCalculo: e.target.value })}>
                  <option value="PORCENTAJE_VENTA">% sobre Venta</option>
                  <option value="PORCENTAJE_UTILIDAD">% sobre Utilidad</option>
                  <option value="MONTO_FIJO">Monto Fijo</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">% Comisión</label>
                <input type="number" step="0.01" className="input-field" required value={configForm.porcentajeComision} onChange={(e) => setConfigForm({ ...configForm, porcentajeComision: Number(e.target.value) })} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Meta Mensual</label>
                <input type="number" step="0.01" className="input-field" value={configForm.metaMensual} onChange={(e) => setConfigForm({ ...configForm, metaMensual: Number(e.target.value) })} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Bono por Meta</label>
                <input type="number" step="0.01" className="input-field" value={configForm.bonoMeta} onChange={(e) => setConfigForm({ ...configForm, bonoMeta: Number(e.target.value) })} />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => { setShowModal(false); setEditing(null); }} className="btn-secondary">Cancelar</button>
                <button type="submit" className="btn-primary" disabled={createMutation.isPending || updateMutation.isPending}>
                  {editing ? 'Guardar Cambios' : 'Crear Configuración'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
