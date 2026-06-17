import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { metodosPagoApi } from '@/services/api';
import { CreditCard, Plus, Edit2, X } from 'lucide-react';
import toast from 'react-hot-toast';

interface MetodoPago {
  id: number;
  codigo: string;
  nombre: string;
  requiereReferencia: boolean;
  activo: boolean;
}

export default function MetodosPagoPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<MetodoPago | null>(null);
  const [codigo, setCodigo] = useState('');
  const [nombre, setNombre] = useState('');
  const [requiereReferencia, setRequiereReferencia] = useState(false);
  const [activo, setActivo] = useState(true);

  const { data: metodos, isLoading } = useQuery({
    queryKey: ['metodos-pago'],
    queryFn: () => metodosPagoApi.list().then((r) => r.data),
  });

  const createMutation = useMutation({
    mutationFn: (data: any) => metodosPagoApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['metodos-pago'] });
      toast.success('Método de pago creado');
      closeModal();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al crear'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) => metodosPagoApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['metodos-pago'] });
      toast.success('Método de pago actualizado');
      closeModal();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al actualizar'),
  });

  const openCreate = () => {
    setEditing(null);
    setCodigo('');
    setNombre('');
    setRequiereReferencia(false);
    setActivo(true);
    setShowModal(true);
  };

  const openEdit = (m: MetodoPago) => {
    setEditing(m);
    setCodigo(m.codigo);
    setNombre(m.nombre);
    setRequiereReferencia(m.requiereReferencia);
    setActivo(m.activo);
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditing(null);
    setCodigo('');
    setNombre('');
    setRequiereReferencia(false);
    setActivo(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editing) {
      updateMutation.mutate({ id: editing.id, data: { codigo, nombre, requiereReferencia, activo } });
    } else {
      createMutation.mutate({ codigo, nombre, requiereReferencia });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title flex items-center gap-2"><CreditCard className="w-6 h-6" /> Métodos de Pago</h1>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2">
          <Plus className="w-4 h-4" /> Nuevo Método
        </button>
      </div>

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Código</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Nombre</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Requiere Referencia</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Activo</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr><td colSpan={5} className="text-center py-8 text-gray-400">Cargando...</td></tr>
            ) : !metodos?.length ? (
              <tr><td colSpan={5} className="text-center py-8 text-gray-400"><CreditCard className="w-12 h-12 mx-auto mb-2 opacity-30" />Sin métodos de pago</td></tr>
            ) : (
              metodos?.map((m: MetodoPago) => (
                <tr key={m.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm font-mono">{m.codigo}</td>
                  <td className="px-4 py-3 text-sm font-medium">{m.nombre}</td>
                  <td className="px-4 py-3 text-center text-sm">{m.requiereReferencia ? 'Sí' : 'No'}</td>
                  <td className="px-4 py-3 text-center">
                    <span className={m.activo ? 'badge-success' : 'badge-danger'}>{m.activo ? 'Sí' : 'No'}</span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <button onClick={() => openEdit(m)} className="text-primary-600 hover:text-primary-800" title="Editar">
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
              <h2 className="text-lg font-semibold">{editing ? 'Editar Método de Pago' : 'Nuevo Método de Pago'}</h2>
              <button onClick={closeModal} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Código *</label>
                <input type="text" className="input-field" required value={codigo} onChange={(e) => setCodigo(e.target.value)} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Nombre *</label>
                <input type="text" className="input-field" required value={nombre} onChange={(e) => setNombre(e.target.value)} />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={requiereReferencia} onChange={(e) => setRequiereReferencia(e.target.checked)} className="rounded border-gray-300" />
                Requiere referencia (cheque, transferencia)
              </label>
              {editing && (
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} className="rounded border-gray-300" />
                  Activo
                </label>
              )}
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={closeModal} className="btn-secondary">Cancelar</button>
                <button type="submit" className="btn-primary" disabled={createMutation.isPending || updateMutation.isPending}>
                  {editing ? 'Guardar Cambios' : 'Crear Método'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
