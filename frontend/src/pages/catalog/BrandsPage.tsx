import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { productsApi } from '@/services/api';
import { Tag, Plus, Edit2, X } from 'lucide-react';
import toast from 'react-hot-toast';

interface Brand {
  id: number;
  nombre: string;
  activo: boolean;
}

export default function BrandsPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Brand | null>(null);
  const [nombre, setNombre] = useState('');
  const [activo, setActivo] = useState(true);

  const { data: brands, isLoading } = useQuery({
    queryKey: ['products', 'brands'],
    queryFn: () => productsApi.brands().then((r) => r.data),
  });

  const createMutation = useMutation({
    mutationFn: (data: { nombre: string }) => productsApi.createBrand(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products', 'brands'] });
      toast.success('Marca creada');
      setShowModal(false);
      setNombre('');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al crear'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: { nombre?: string; activo?: boolean } }) =>
      productsApi.updateBrand(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products', 'brands'] });
      toast.success('Marca actualizada');
      setShowModal(false);
      setEditing(null);
      setNombre('');
      setActivo(true);
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al actualizar'),
  });

  const openCreate = () => {
    setEditing(null);
    setNombre('');
    setActivo(true);
    setShowModal(true);
  };

  const openEdit = (brand: Brand) => {
    setEditing(brand);
    setNombre(brand.nombre);
    setActivo(brand.activo);
    setShowModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim()) return;
    if (editing) {
      updateMutation.mutate({ id: editing.id, data: { nombre, activo } });
    } else {
      createMutation.mutate({ nombre });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title flex items-center gap-2"><Tag className="w-6 h-6" /> Marcas</h1>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2">
          <Plus className="w-4 h-4" /> Nueva Marca
        </button>
      </div>

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">ID</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Nombre</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Activo</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr><td colSpan={4} className="text-center py-8 text-gray-400">Cargando...</td></tr>
            ) : !brands?.length ? (
              <tr><td colSpan={4} className="text-center py-8 text-gray-400">Sin marcas registradas</td></tr>
            ) : (
              brands?.map((b: Brand) => (
                <tr key={b.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm font-mono">{b.id}</td>
                  <td className="px-4 py-3 text-sm font-medium">{b.nombre}</td>
                  <td className="px-4 py-3 text-center">
                    <span className={b.activo ? 'badge-success' : 'badge-danger'}>{b.activo ? 'Sí' : 'No'}</span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <button onClick={() => openEdit(b)} className="text-primary-600 hover:text-primary-800" title="Editar">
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
              <h2 className="text-lg font-semibold">{editing ? 'Editar Marca' : 'Nueva Marca'}</h2>
              <button onClick={() => { setShowModal(false); setEditing(null); }} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Nombre</label>
                <input type="text" className="input-field" required value={nombre} onChange={(e) => setNombre(e.target.value)} />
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
                  {editing ? 'Guardar Cambios' : 'Crear Marca'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
