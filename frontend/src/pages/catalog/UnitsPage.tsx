import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { productsApi } from '@/services/api';
import { Ruler, Plus, Edit2, X } from 'lucide-react';
import toast from 'react-hot-toast';

interface Unit {
  id: number;
  codigo: string;
  nombre: string;
  abreviacion: string;
  tipo: string;
  activo: boolean;
}

export default function UnitsPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Unit | null>(null);
  const [form, setForm] = useState({ codigo: '', nombre: '', abreviacion: '', tipo: 'UNIDAD' });
  const [activo, setActivo] = useState(true);

  const { data: units, isLoading } = useQuery({
    queryKey: ['products', 'units'],
    queryFn: () => productsApi.units().then((r) => r.data),
  });

  const createMutation = useMutation({
    mutationFn: (data: typeof form) => productsApi.createUnit(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products', 'units'] });
      toast.success('Unidad creada');
      setShowModal(false);
      setForm({ codigo: '', nombre: '', abreviacion: '', tipo: 'UNIDAD' });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al crear'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<typeof form & { activo: boolean }> }) =>
      productsApi.updateUnit(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products', 'units'] });
      toast.success('Unidad actualizada');
      setShowModal(false);
      setEditing(null);
      setForm({ codigo: '', nombre: '', abreviacion: '', tipo: 'UNIDAD' });
      setActivo(true);
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al actualizar'),
  });

  const openCreate = () => {
    setEditing(null);
    setForm({ codigo: '', nombre: '', abreviacion: '', tipo: 'UNIDAD' });
    setActivo(true);
    setShowModal(true);
  };

  const openEdit = (u: Unit) => {
    setEditing(u);
    setForm({ codigo: u.codigo, nombre: u.nombre, abreviacion: u.abreviacion, tipo: u.tipo });
    setActivo(u.activo);
    setShowModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editing) {
      updateMutation.mutate({ id: editing.id, data: { ...form, activo } });
    } else {
      createMutation.mutate(form);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title flex items-center gap-2"><Ruler className="w-6 h-6" /> Unidades de Medida</h1>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2">
          <Plus className="w-4 h-4" /> Nueva Unidad
        </button>
      </div>

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Código</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Nombre</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Abreviación</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Tipo</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Activo</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr><td colSpan={6} className="text-center py-8 text-gray-400">Cargando...</td></tr>
            ) : !units?.length ? (
              <tr><td colSpan={6} className="text-center py-8 text-gray-400">Sin unidades registradas</td></tr>
            ) : (
              units?.map((u: Unit) => (
                <tr key={u.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm font-mono">{u.codigo}</td>
                  <td className="px-4 py-3 text-sm font-medium">{u.nombre}</td>
                  <td className="px-4 py-3 text-sm text-gray-500">{u.abreviacion}</td>
                  <td className="px-4 py-3 text-sm">{u.tipo}</td>
                  <td className="px-4 py-3 text-center">
                    <span className={u.activo ? 'badge-success' : 'badge-danger'}>{u.activo ? 'Sí' : 'No'}</span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <button onClick={() => openEdit(u)} className="text-primary-600 hover:text-primary-800" title="Editar">
                      <Edit2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 mx-4">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold">{editing ? 'Editar Unidad' : 'Nueva Unidad'}</h2>
              <button onClick={() => { setShowModal(false); setEditing(null); }} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Código</label>
                <input type="text" className="input-field" required value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.target.value })} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Nombre</label>
                <input type="text" className="input-field" required value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Abreviación</label>
                <input type="text" className="input-field" required value={form.abreviacion} onChange={(e) => setForm({ ...form, abreviacion: e.target.value })} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Tipo</label>
                <select className="input-field" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
                  <option value="UNIDAD">Unidad</option>
                  <option value="VOLUMEN">Volumen</option>
                  <option value="PESO">Peso</option>
                  <option value="TIEMPO">Tiempo</option>
                </select>
              </div>
              {editing && (
                <div className="flex items-center gap-2">
                  <input type="checkbox" id="activo" checked={activo} onChange={(e) => setActivo(e.target.checked)} className="rounded border-gray-300" />
                  <label htmlFor="activo" className="text-sm text-gray-700">Activo</label>
                </div>
              )}
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => { setShowModal(false); setEditing(null); }} className="btn-secondary">Cancelar</button>
                <button type="submit" className="btn-primary" disabled={createMutation.isPending || updateMutation.isPending}>
                  {editing ? 'Guardar Cambios' : 'Crear Unidad'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
