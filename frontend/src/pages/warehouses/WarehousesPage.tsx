import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { warehousesApi, usersApi, sucursalesApi } from '@/services/api';
import { Plus, Edit2, Package, X } from 'lucide-react';
import toast from 'react-hot-toast';

interface WarehouseForm {
  codigo: string;
  nombre: string;
  tipo: string;
  sucursalId: number | '';
  direccion: string;
  responsableId: number | '';
}

const defaultForm: WarehouseForm = {
  codigo: '', nombre: '', tipo: 'ALMACEN', sucursalId: '', direccion: '', responsableId: '',
};

export default function WarehousesPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<WarehouseForm>(defaultForm);

  const { data: warehouses, isLoading } = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => warehousesApi.list().then((r) => r.data),
  });

  const { data: users } = useQuery({
    queryKey: ['users'],
    queryFn: () => usersApi.list({ limit: 100 }).then((r) => r.data),
    enabled: showModal,
  });

  const { data: sucursales } = useQuery({
    queryKey: ['sucursales'],
    queryFn: () => sucursalesApi.list().then((r) => r.data),
    enabled: showModal,
  });

  const createMutation = useMutation({
    mutationFn: (data: any) => warehousesApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['warehouses'] });
      toast.success('Almacén creado');
      closeModal();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al crear'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) => warehousesApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['warehouses'] });
      toast.success('Almacén actualizado');
      closeModal();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al actualizar'),
  });

  const openCreate = () => {
    setEditing(null);
    setForm(defaultForm);
    setShowModal(true);
  };

  const openEdit = (w: any) => {
    setEditing(w);
    setForm({
      codigo: w.codigo || '',
      nombre: w.nombre || '',
      tipo: w.tipo || 'ALMACEN',
      sucursalId: w.sucursalId ?? '',
      direccion: w.direccion || '',
      responsableId: w.responsableId ?? '',
    });
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditing(null);
    setForm(defaultForm);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      ...form,
      responsableId: form.responsableId || null,
    };
    if (editing) {
      updateMutation.mutate({ id: editing.id, data: payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Almacenes</h1>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2">
          <Plus className="w-4 h-4" /> Nuevo Almacén
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {isLoading ? <div className="col-span-full text-center py-8 text-gray-400">Cargando...</div> :
         warehouses?.map((w: any) => (
          <div key={w.id} className="card relative group">
            <button onClick={() => openEdit(w)} className="absolute top-3 right-3 text-gray-300 hover:text-primary-600 opacity-0 group-hover:opacity-100 transition-opacity" title="Editar">
              <Edit2 className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-3 mb-3">
              <div className="p-2 bg-primary-100 rounded-lg"><Package className="w-5 h-5 text-primary-600" /></div>
              <div>
                <h3 className="font-semibold">{w.nombre}</h3>
                <p className="text-xs text-gray-500">{w.tipo} - {w.sucursal?.nombre}</p>
              </div>
            </div>
            <div className="flex justify-between text-sm text-gray-500">
              <span>Código: {w.codigo}</span>
              <span className={w.activo ? 'badge-success' : 'badge-gray'}>{w.activo ? 'Activo' : 'Inactivo'}</span>
            </div>
            <div className="text-xs text-gray-400 mt-1">
              {w.direccion && <span>{w.direccion}</span>}
              {w.responsable?.nombre && <span> | Resp: {w.responsable.nombre} {w.responsable.apellidos}</span>}
            </div>
          </div>
        ))}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg p-6 mx-4">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold">{editing ? 'Editar Almacén' : 'Nuevo Almacén'}</h2>
              <button onClick={closeModal} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Código *</label>
                  <input type="text" className="input-field" required value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.target.value })} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Tipo</label>
                  <select className="input-field" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
                    <option value="ALMACEN">Almacén</option>
                    <option value="SUCURSAL">Sucursal</option>
                    <option value="BODEGA">Bodega</option>
                    <option value="VEHICULO">Camioneta (reparto)</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Nombre *</label>
                  <input type="text" className="input-field" required value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Sucursal *</label>
                <select className="input-field" required value={form.sucursalId} onChange={(e) => setForm({ ...form, sucursalId: e.target.value ? Number(e.target.value) as any : '' })}>
                  <option value="">Seleccionar sucursal...</option>
                  {sucursales?.map((s: any) => <option key={s.id} value={s.id}>{s.nombre} ({s.codigo})</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Dirección</label>
                <textarea className="input-field" rows={2} value={form.direccion} onChange={(e) => setForm({ ...form, direccion: e.target.value })} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Responsable</label>
                <select className="input-field" value={form.responsableId} onChange={(e) => setForm({ ...form, responsableId: e.target.value ? Number(e.target.value) as any : '' })}>
                  <option value="">Sin responsable</option>
                  {users?.map((u: any) => <option key={u.id} value={u.id}>{u.nombre} {u.apellidos}</option>)}
                </select>
              </div>
              {editing && (
                <div className="flex items-center gap-2">
                  <input type="checkbox" id="w-activo" checked={editing.activo} onChange={(e) => setEditing({ ...editing, activo: e.target.checked })} className="rounded border-gray-300" />
                  <label htmlFor="w-activo" className="text-sm text-gray-700">Activo</label>
                </div>
              )}
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={closeModal} className="btn-secondary">Cancelar</button>
                <button type="submit" className="btn-primary" disabled={createMutation.isPending || updateMutation.isPending}>
                  {editing ? 'Guardar Cambios' : 'Crear Almacén'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
