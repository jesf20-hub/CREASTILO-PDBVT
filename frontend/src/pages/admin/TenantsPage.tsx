import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { tenantsApi } from '@/services/api';
import { Building2, Plus, Trash2, Globe, Check, X } from 'lucide-react';
import toast from 'react-hot-toast';

export default function TenantsPage() {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({ nombre: '', subdomain: '', config: '{}' });

  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['tenants'],
    queryFn: () => tenantsApi.list().then((r: any) => r.data),
  });

  const createMutation = useMutation({
    mutationFn: (data: any) => tenantsApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenants'] });
      toast.success('Tenant creado');
      resetForm();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al crear'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) => tenantsApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenants'] });
      toast.success('Tenant actualizado');
      resetForm();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al actualizar'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => tenantsApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenants'] });
      toast.success('Tenant eliminado');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al eliminar'),
  });

  const resetForm = () => {
    setShowForm(false);
    setEditingId(null);
    setForm({ nombre: '', subdomain: '', config: '{}' });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let configParsed = {};
    try { configParsed = JSON.parse(form.config); } catch { alert('JSON invalido en config'); return; }
    const payload = { ...form, config: configParsed };
    if (editingId) {
      updateMutation.mutate({ id: editingId, data: payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  const handleEdit = (t: any) => {
    setEditingId(t.id);
    setForm({ nombre: t.nombre, subdomain: t.subdomain, config: t.config ? JSON.stringify(t.config, null, 2) : '{}' });
    setShowForm(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Tenants (Multi-tenant)</h1>
        <button onClick={() => { resetForm(); setShowForm(!showForm); }} className="btn-primary flex items-center gap-2">
          <Plus className="w-4 h-4" /> Nuevo Tenant
        </button>
      </div>

      {showForm && (
        <div className="card">
          <h3 className="font-semibold mb-4">{editingId ? 'Editar' : 'Crear'} Tenant</h3>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Nombre</label>
              <input type="text" className="input-field" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} required />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Subdominio</label>
              <input type="text" className="input-field" value={form.subdomain} onChange={(e) => setForm({ ...form, subdomain: e.target.value })} required placeholder="ej. tienda1" />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Config (JSON)</label>
              <textarea className="input-field font-mono text-sm" rows={4} value={form.config} onChange={(e) => setForm({ ...form, config: e.target.value })} />
            </div>
            <div className="md:col-span-2 flex gap-3">
              <button type="submit" className="btn-primary" disabled={createMutation.isPending || updateMutation.isPending}>
                {editingId ? 'Actualizar' : 'Crear'}
              </button>
              <button type="button" onClick={resetForm} className="btn-secondary">Cancelar</button>
            </div>
          </form>
        </div>
      )}

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Nombre</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Subdominio</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Activo</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Sucursales</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Creado</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr><td colSpan={6} className="text-center py-8 text-gray-400">Cargando...</td></tr>
            ) : data?.length > 0 ? (
              data.map((t: any) => (
                <tr key={t.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm font-medium">{t.nombre}</td>
                  <td className="px-4 py-3 text-sm font-mono text-primary-600">
                    <span className="flex items-center gap-1"><Globe className="w-3 h-3" /> {t.subdomain}</span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    {t.activo ? <Check className="w-4 h-4 text-green-500 mx-auto" /> : <X className="w-4 h-4 text-red-500 mx-auto" />}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-500">{t.sucursales?.length || 0} sucursal(es)</td>
                  <td className="px-4 py-3 text-sm text-gray-500">{new Date(t.createdAt).toLocaleDateString()}</td>
                  <td className="px-4 py-3 text-center">
                    <div className="flex justify-center gap-2">
                      <button onClick={() => handleEdit(t)} className="text-primary-600 hover:text-primary-800 text-sm">Editar</button>
                      <button onClick={() => { if (confirm('Eliminar tenant?')) deleteMutation.mutate(t.id); }} className="text-red-600 hover:text-red-800">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            ) : (
              <tr><td colSpan={6} className="text-center py-8 text-gray-400">No hay tenants registrados</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
