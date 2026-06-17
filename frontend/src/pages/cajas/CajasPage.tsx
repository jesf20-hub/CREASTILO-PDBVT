import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import { Plus, Edit2, Ban } from 'lucide-react';
import toast from 'react-hot-toast';

export default function CajasPage() {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [form, setForm] = useState({ codigo: '', nombre: '', sucursalId: 1, ubicacion: '' });

  const { data, isLoading } = useQuery({ queryKey: ['cajas'], queryFn: () => api.get('/cajas').then((r: any) => r.data) });
  const { data: sucursales } = useQuery({ queryKey: ['sucursales'], queryFn: () => api.get('/sucursales').then((r: any) => r.data) });

  const saveMutation = useMutation({
    mutationFn: (d: any) => editId ? api.put(`/cajas/${editId}`, d) : api.post('/cajas', d),
    onSuccess: () => { toast.success(editId ? 'Caja actualizada' : 'Caja creada'); setShowForm(false); setEditId(null); setForm({ codigo: '', nombre: '', sucursalId: 1, ubicacion: '' }); queryClient.invalidateQueries({ queryKey: ['cajas'] }); },
    onError: (e: any) => toast.error(e.response?.data?.message || 'Error'),
  });

  const deactivateMutation = useMutation({
    mutationFn: (id: number) => api.post(`/cajas/${id}/deactivate`),
    onSuccess: () => { toast.success('Caja desactivada'); queryClient.invalidateQueries({ queryKey: ['cajas'] }); },
  });

  const openEdit = (c: any) => { setEditId(c.id); setForm({ codigo: c.codigo, nombre: c.nombre, sucursalId: c.sucursalId, ubicacion: c.ubicacion || '' }); setShowForm(true); };

  if (isLoading) return <div className="p-8 text-gray-400">Cargando...</div>;

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Cajas Registradoras</h1>
        <button onClick={() => { setEditId(null); setForm({ codigo: '', nombre: '', sucursalId: 1, ubicacion: '' }); setShowForm(true); }} className="btn-primary flex items-center gap-2"><Plus className="w-4 h-4" /> Nueva Caja</button>
      </div>

      {showForm && (
        <div className="card space-y-3">
          <h3 className="font-semibold">{editId ? 'Editar' : 'Nueva'} Caja</h3>
          <div className="grid grid-cols-2 gap-3">
            <input placeholder="Codigo" value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.target.value })} className="input-field" />
            <input placeholder="Nombre" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} className="input-field" />
            <select value={form.sucursalId} onChange={(e) => setForm({ ...form, sucursalId: +e.target.value })} className="input-field">
              {sucursales?.data?.map((s: any) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </select>
            <input placeholder="Ubicacion" value={form.ubicacion} onChange={(e) => setForm({ ...form, ubicacion: e.target.value })} className="input-field" />
          </div>
          <div className="flex gap-2">
            <button onClick={() => saveMutation.mutate(form)} className="btn-primary">Guardar</button>
            <button onClick={() => setShowForm(false)} className="btn-secondary">Cancelar</button>
          </div>
        </div>
      )}

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Codigo</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Nombre</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Sucursal</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Ubicacion</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500 w-24">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {data?.length === 0 && <tr><td colSpan={5} className="text-center py-8 text-gray-400">No hay cajas registradas</td></tr>}
            {data?.map((c: any) => (
              <tr key={c.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 text-sm font-mono">{c.codigo}</td>
                <td className="px-4 py-3 text-sm font-medium">{c.nombre}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{c.sucursal?.nombre}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{c.ubicacion || '-'}</td>
                <td className="px-4 py-3 text-center flex justify-center gap-2">
                  <button onClick={() => openEdit(c)} className="text-blue-600 hover:text-blue-800"><Edit2 className="w-4 h-4" /></button>
                  <button onClick={() => { if (confirm('¿Desactivar caja?')) deactivateMutation.mutate(c.id); }} className="text-red-500"><Ban className="w-4 h-4" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
