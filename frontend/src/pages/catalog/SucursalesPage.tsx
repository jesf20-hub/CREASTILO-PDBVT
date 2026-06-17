import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { sucursalesApi } from '@/services/api';
import { Building2, Plus, Edit2, X } from 'lucide-react';
import toast from 'react-hot-toast';

export default function SucursalesPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState({ codigo: '', nombre: '', direccion: '', ciudad: '', estado: '', cp: '', telefono: '', email: '', responsable: '' });
  const [activo, setActivo] = useState(true);

  const { data: sucursales, isLoading } = useQuery({
    queryKey: ['sucursales'],
    queryFn: () => sucursalesApi.list().then((r) => r.data),
  });

  const createMutation = useMutation({
    mutationFn: (data: any) => sucursalesApi.create(data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['sucursales'] }); toast.success('Sucursal creada'); closeModal(); },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) => sucursalesApi.update(id, data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['sucursales'] }); toast.success('Sucursal actualizada'); closeModal(); },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error'),
  });

  const openCreate = () => { setEditing(null); setForm({ codigo: '', nombre: '', direccion: '', ciudad: '', estado: '', cp: '', telefono: '', email: '', responsable: '' }); setActivo(true); setShowModal(true); };
  const openEdit = (s: any) => { setEditing(s); setForm({ codigo: s.codigo, nombre: s.nombre, direccion: s.direccion || '', ciudad: s.ciudad || '', estado: s.estado || '', cp: s.cp || '', telefono: s.telefono || '', email: s.email || '', responsable: s.responsable || '' }); setActivo(s.activo); setShowModal(true); };
  const closeModal = () => { setShowModal(false); setEditing(null); };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editing) updateMutation.mutate({ id: editing.id, data: { ...form, activo } });
    else createMutation.mutate(form);
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title flex items-center gap-2"><Building2 className="w-6 h-6" /> Sucursales</h1>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2"><Plus className="w-4 h-4" /> Nueva Sucursal</button>
      </div>
      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Código</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Nombre</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Ciudad</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Estado</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Teléfono</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Almacenes</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Usuarios</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Activo</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? <tr><td colSpan={9} className="text-center py-8 text-gray-400">Cargando...</td></tr> :
             !sucursales?.length ? <tr><td colSpan={9} className="text-center py-8 text-gray-400"><Building2 className="w-12 h-12 mx-auto mb-2 opacity-30" />Sin sucursales</td></tr> :
             sucursales.map((s: any) => (
              <tr key={s.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 text-sm font-mono">{s.codigo}</td>
                <td className="px-4 py-3 text-sm font-medium">{s.nombre}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{s.ciudad}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{s.estado}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{s.telefono || '-'}</td>
                <td className="px-4 py-3 text-center text-sm">{s._count?.almacenes || 0}</td>
                <td className="px-4 py-3 text-center text-sm">{s._count?.usuarios || 0}</td>
                <td className="px-4 py-3 text-center"><span className={s.activo ? 'badge-success' : 'badge-danger'}>{s.activo ? 'Sí' : 'No'}</span></td>
                <td className="px-4 py-3 text-center"><button onClick={() => openEdit(s)} className="text-primary-600 hover:text-primary-800"><Edit2 className="w-4 h-4" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 overflow-y-auto py-8">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg p-6 mx-4">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold">{editing ? 'Editar Sucursal' : 'Nueva Sucursal'}</h2>
              <button onClick={closeModal} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div><label className="block text-sm font-medium text-gray-700 mb-1">Código *</label><input type="text" className="input-field" required value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.target.value })} /></div>
                <div><label className="block text-sm font-medium text-gray-700 mb-1">Nombre *</label><input type="text" className="input-field" required value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} /></div>
                <div><label className="block text-sm font-medium text-gray-700 mb-1">Ciudad</label><input type="text" className="input-field" value={form.ciudad} onChange={(e) => setForm({ ...form, ciudad: e.target.value })} /></div>
                <div><label className="block text-sm font-medium text-gray-700 mb-1">Estado</label><input type="text" className="input-field" value={form.estado} onChange={(e) => setForm({ ...form, estado: e.target.value })} /></div>
                <div><label className="block text-sm font-medium text-gray-700 mb-1">CP</label><input type="text" className="input-field" value={form.cp} onChange={(e) => setForm({ ...form, cp: e.target.value })} /></div>
                <div><label className="block text-sm font-medium text-gray-700 mb-1">Teléfono</label><input type="text" className="input-field" value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} /></div>
                <div className="col-span-2"><label className="block text-sm font-medium text-gray-700 mb-1">Email</label><input type="email" className="input-field" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
                <div className="col-span-2"><label className="block text-sm font-medium text-gray-700 mb-1">Dirección</label><textarea className="input-field" rows={2} value={form.direccion} onChange={(e) => setForm({ ...form, direccion: e.target.value })} /></div>
                <div className="col-span-2"><label className="block text-sm font-medium text-gray-700 mb-1">Responsable</label><input type="text" className="input-field" value={form.responsable} onChange={(e) => setForm({ ...form, responsable: e.target.value })} /></div>
              </div>
              {editing && (
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} className="rounded border-gray-300" /> Activo</label>
              )}
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={closeModal} className="btn-secondary">Cancelar</button>
                <button type="submit" className="btn-primary" disabled={createMutation.isPending || updateMutation.isPending}>
                  {editing ? 'Guardar Cambios' : 'Crear Sucursal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
