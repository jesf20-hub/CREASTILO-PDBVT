import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { usersApi, sucursalesApi, tenantsApi } from '@/services/api';
import { Search, Shield, Plus, Edit2, X } from 'lucide-react';
import toast from 'react-hot-toast';

export default function UsersPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState({ username: '', password: '', nombre: '', apellidos: '', email: '', sucursalId: '' as number | '', tenantId: '' as number | '', estatus: 'ACTIVO' });

  const { data, isLoading } = useQuery({
    queryKey: ['users', page],
    queryFn: () => usersApi.list({ page, limit: 20 }).then((r) => r.data),
  });

  const { data: sucursales } = useQuery({
    queryKey: ['sucursales'],
    queryFn: () => sucursalesApi.list().then((r) => r.data),
    enabled: showModal,
  });

  const { data: tenants } = useQuery({
    queryKey: ['tenants'],
    queryFn: () => tenantsApi.list().then((r) => r.data),
    enabled: showModal,
  });

  const createMutation = useMutation({
    mutationFn: (data: any) => usersApi.create(data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['users'] }); toast.success('Usuario creado'); closeModal(); },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) => usersApi.update(id, data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['users'] }); toast.success('Usuario actualizado'); closeModal(); },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error'),
  });

  const openCreate = () => { setEditing(null); setForm({ username: '', password: '', nombre: '', apellidos: '', email: '', sucursalId: '', tenantId: '', estatus: 'ACTIVO' }); setShowModal(true); };
  const openEdit = (u: any) => { setEditing(u); setForm({ username: u.username, password: '', nombre: u.nombre, apellidos: u.apellidos || '', email: u.email || '', sucursalId: u.sucursalId ?? '', tenantId: u.tenantId ?? '', estatus: u.estatus }); setShowModal(true); };
  const closeModal = () => { setShowModal(false); setEditing(null); };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload: any = { username: form.username, nombre: form.nombre, apellidos: form.apellidos, email: form.email, sucursalId: form.sucursalId || null, tenantId: form.tenantId || null, estatus: form.estatus };
    if (!editing) payload.password = form.password;
    if (editing) updateMutation.mutate({ id: editing.id, data: payload });
    else createMutation.mutate(payload);
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Usuarios del Sistema</h1>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2"><Plus className="w-4 h-4" /> Nuevo Usuario</button>
      </div>
      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Usuario</th><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Nombre</th><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Email</th><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Roles</th><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Sucursal</th><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Tenant</th><th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Estatus</th><th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Último Acceso</th><th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acción</th></tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? <tr><td colSpan={9} className="text-center py-8 text-gray-400">Cargando...</td></tr> :
             data?.data?.map((u: any) => (
              <tr key={u.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 text-sm font-mono flex items-center gap-2"><Shield className="w-4 h-4 text-gray-400" />{u.username}</td>
                <td className="px-4 py-3 text-sm">{u.nombre} {u.apellidos}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{u.email}</td>
                <td className="px-4 py-3 text-sm">{u.roles?.map((r: any) => <span key={r.rol?.id} className="badge-info mr-1">{r.rol?.nombre}</span>)}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{u.sucursal?.nombre || '-'}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{u.tenant?.nombre || '-'}</td>
                <td className="px-4 py-3 text-center"><span className={u.estatus === 'ACTIVO' ? 'badge-success' : 'badge-danger'}>{u.estatus}</span></td>
                <td className="px-4 py-3 text-sm text-right text-gray-500">{u.ultimoAcceso ? new Date(u.ultimoAcceso).toLocaleString() : 'Nunca'}</td>
                <td className="px-4 py-3 text-center">
                  <button onClick={() => openEdit(u)} className="text-primary-600 hover:text-primary-800"><Edit2 className="w-4 h-4" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 mx-4">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold">{editing ? 'Editar Usuario' : 'Nuevo Usuario'}</h2>
              <button onClick={closeModal} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Username *</label>
                  <input type="text" className="input-field" required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
                </div>
                {!editing && (
                  <div className="col-span-2">
                    <label className="block text-sm font-medium text-gray-700 mb-1">Contraseña *</label>
                    <input type="password" className="input-field" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                  </div>
                )}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Nombre *</label>
                  <input type="text" className="input-field" required value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Apellidos</label>
                  <input type="text" className="input-field" value={form.apellidos} onChange={(e) => setForm({ ...form, apellidos: e.target.value })} />
                </div>
                <div className="col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                  <input type="email" className="input-field" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Sucursal</label>
                  <select className="input-field" value={form.sucursalId} onChange={(e) => setForm({ ...form, sucursalId: e.target.value ? Number(e.target.value) as any : '' })}>
                    <option value="">Seleccionar...</option>
                    {sucursales?.map((s: any) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Tenant</label>
                  <select className="input-field" value={form.tenantId} onChange={(e) => setForm({ ...form, tenantId: e.target.value ? Number(e.target.value) as any : '' })}>
                    <option value="">Sin tenant (ve todas las sucursales)</option>
                    {tenants?.map((t: any) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Estatus</label>
                  <select className="input-field" value={form.estatus} onChange={(e) => setForm({ ...form, estatus: e.target.value })}>
                    <option value="ACTIVO">Activo</option>
                    <option value="INACTIVO">Inactivo</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={closeModal} className="btn-secondary">Cancelar</button>
                <button type="submit" className="btn-primary" disabled={createMutation.isPending || updateMutation.isPending}>
                  {editing ? 'Guardar Cambios' : 'Crear Usuario'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
