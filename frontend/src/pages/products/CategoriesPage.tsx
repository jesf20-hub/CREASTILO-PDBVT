import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { productsApi } from '@/services/api';
import { Package, Plus, Edit2, X } from 'lucide-react';
import toast from 'react-hot-toast';

interface Category {
  id: number;
  codigo: string;
  nombre: string;
  activo: boolean;
  categoriaPadreId?: number;
  _count?: { productos: number };
  subcategorias?: Category[];
}

interface CategoryForm {
  codigo: string;
  nombre: string;
  categoriaPadreId?: number | null;
}

export default function CategoriesPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [form, setForm] = useState<CategoryForm>({ codigo: '', nombre: '', categoriaPadreId: null });

  const { data: categories, isLoading } = useQuery({
    queryKey: ['products', 'categories'],
    queryFn: () => productsApi.categories().then((r) => r.data),
  });

  const createMutation = useMutation({
    mutationFn: (data: CategoryForm) => productsApi.createCategory(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products', 'categories'] });
      toast.success('Categoría creada');
      setShowModal(false);
      setForm({ codigo: '', nombre: '', categoriaPadreId: null });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al crear'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<CategoryForm & { activo: boolean }> }) =>
      productsApi.updateCategory(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products', 'categories'] });
      toast.success('Categoría actualizada');
      setShowModal(false);
      setEditing(null);
      setForm({ codigo: '', nombre: '', categoriaPadreId: null });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al actualizar'),
  });

  const openCreate = () => {
    setEditing(null);
    setForm({ codigo: '', nombre: '', categoriaPadreId: null });
    setShowModal(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setForm({ codigo: cat.codigo, nombre: cat.nombre, categoriaPadreId: cat.categoriaPadreId ?? null });
    setShowModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editing) {
      updateMutation.mutate({ id: editing.id, data: form });
    } else {
      createMutation.mutate(form);
    }
  };

  const renderCategoryRow = (cat: Category, depth = 0) => (
    <tr key={cat.id} className="hover:bg-gray-50">
      <td className="px-4 py-3 text-sm font-mono" style={{ paddingLeft: `${16 + depth * 24}px` }}>
        {depth > 0 && <span className="text-gray-300 mr-1">└─ </span>}
        {cat.codigo}
      </td>
      <td className="px-4 py-3 text-sm font-medium">{cat.nombre}</td>
      <td className="px-4 py-3 text-sm text-gray-500">{cat.subcategorias?.length || 0}</td>
      <td className="px-4 py-3 text-sm text-gray-500">{cat._count?.productos || 0}</td>
      <td className="px-4 py-3 text-center">
        <span className={cat.activo ? 'badge-success' : 'badge-danger'}>{cat.activo ? 'Sí' : 'No'}</span>
      </td>
      <td className="px-4 py-3 text-center">
        <button onClick={() => openEdit(cat)} className="text-primary-600 hover:text-primary-800" title="Editar">
          <Edit2 className="w-4 h-4" />
        </button>
      </td>
    </tr>
  );

  const renderCategoryTree = (cats: Category[], depth = 0): JSX.Element[] => {
    const rows: JSX.Element[] = [];
    for (const cat of cats) {
      rows.push(renderCategoryRow(cat, depth));
      if (cat.subcategorias?.length) {
        rows.push(...renderCategoryTree(cat.subcategorias, depth + 1));
      }
    }
    return rows;
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title flex items-center gap-2">
          <Package className="w-6 h-6" /> Categorías de Productos
        </h1>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2">
          <Plus className="w-4 h-4" /> Nueva Categoría
        </button>
      </div>

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Código</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Nombre</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Subcategorías</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Productos</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Activo</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr><td colSpan={6} className="text-center py-8 text-gray-400">Cargando...</td></tr>
            ) : !categories?.length ? (
              <tr><td colSpan={6} className="text-center py-8 text-gray-400">Sin categorías registradas</td></tr>
            ) : (
              renderCategoryTree(categories)
            )}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 mx-4">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold">{editing ? 'Editar Categoría' : 'Nueva Categoría'}</h2>
              <button onClick={() => { setShowModal(false); setEditing(null); }} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Código</label>
                <input
                  type="text" className="input-field" required
                  value={form.codigo}
                  onChange={(e) => setForm({ ...form, codigo: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Nombre</label>
                <input
                  type="text" className="input-field" required
                  value={form.nombre}
                  onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Categoría Padre</label>
                <select
                  className="input-field"
                  value={form.categoriaPadreId ?? ''}
                  onChange={(e) => setForm({ ...form, categoriaPadreId: e.target.value ? Number(e.target.value) : null })}
                >
                  <option value="">(Ninguna - categoría raíz)</option>
                  {(categories || [])
                    .filter((c: Category) => !editing || c.id !== editing.id)
                    .map((c: Category) => (
                      <option key={c.id} value={c.id}>{c.codigo} - {c.nombre}</option>
                    ))}
                </select>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => { setShowModal(false); setEditing(null); }} className="btn-secondary">
                  Cancelar
                </button>
                <button type="submit" className="btn-primary" disabled={createMutation.isPending || updateMutation.isPending}>
                  {editing ? 'Guardar Cambios' : 'Crear Categoría'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
