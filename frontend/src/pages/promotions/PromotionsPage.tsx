import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { promotionsApi } from '@/services/api';
import { Gift, Plus, Edit2, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';

export default function PromotionsPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState({
    codigo: '', nombre: '', descripcion: '', tipoPromocion: 'DESCUENTO_PORCENTAJE',
    valorDescuento: 0, tipoDescuento: 'PORCENTAJE', cantidadMinima: 0,
    montoMinimoCompra: 0, aplicaTodosProductos: true, aplicaTodosClientes: true,
    prioridad: 0, usoMaximoPorCliente: 0, usoMaximoTotal: 0,
    fechaInicio: '', fechaFin: '', activo: true,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['promotions', page],
    queryFn: () => promotionsApi.list({ page, limit: 20 }).then(r => r.data),
  });

  const createMutation = useMutation({
    mutationFn: (data: any) => promotionsApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['promotions'] });
      toast.success('Promoción creada');
      setShowModal(false);
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al crear'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) => promotionsApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['promotions'] });
      toast.success('Promoción actualizada');
      setShowModal(false);
      setEditing(null);
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al actualizar'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => promotionsApi.remove(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['promotions'] });
      toast.success('Promoción eliminada');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al eliminar'),
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      codigo: '', nombre: '', descripcion: '', tipoPromocion: 'DESCUENTO_PORCENTAJE',
      valorDescuento: 0, tipoDescuento: 'PORCENTAJE', cantidadMinima: 0,
      montoMinimoCompra: 0, aplicaTodosProductos: true, aplicaTodosClientes: true,
      prioridad: 0, usoMaximoPorCliente: 0, usoMaximoTotal: 0,
      fechaInicio: '', fechaFin: '', activo: true,
    });
    setShowModal(true);
  };

  const openEdit = (promo: any) => {
    setEditing(promo);
    setForm({
      codigo: promo.codigo, nombre: promo.nombre, descripcion: promo.descripcion || '',
      tipoPromocion: promo.tipoPromocion, valorDescuento: Number(promo.valorDescuento),
      tipoDescuento: promo.tipoDescuento, cantidadMinima: Number(promo.cantidadMinima || 0),
      montoMinimoCompra: Number(promo.montoMinimoCompra || 0),
      aplicaTodosProductos: promo.aplicaTodosProductos, aplicaTodosClientes: promo.aplicaTodosClientes,
      prioridad: promo.prioridad, usoMaximoPorCliente: Number(promo.usoMaximoPorCliente || 0),
      usoMaximoTotal: Number(promo.usoMaximoTotal || 0),
      fechaInicio: promo.fechaInicio ? promo.fechaInicio.split('T')[0] : '',
      fechaFin: promo.fechaFin ? promo.fechaFin.split('T')[0] : '',
      activo: promo.activo,
    });
    setShowModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      ...form,
      valorDescuento: Number(form.valorDescuento),
      prioridad: Number(form.prioridad),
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
        <h1 className="page-title flex items-center gap-2"><Gift className="w-6 h-6" /> Promociones</h1>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2">
          <Plus className="w-4 h-4" /> Nueva Promoción
        </button>
      </div>

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Código</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Nombre</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Tipo</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Descuento</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Vigencia</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Activo</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? <tr><td colSpan={7} className="text-center py-8 text-gray-400">Cargando...</td></tr> :
             data?.data?.length === 0 ? <tr><td colSpan={7} className="text-center py-8 text-gray-400">Sin promociones registradas</td></tr> :
             data?.data?.map((p: any) => (
              <tr key={p.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 text-sm font-mono">{p.codigo}</td>
                <td className="px-4 py-3 text-sm font-medium">{p.nombre}</td>
                <td className="px-4 py-3 text-sm">{p.tipoPromocion}</td>
                <td className="px-4 py-3 text-sm text-right">{p.tipoDescuento === 'PORCENTAJE' ? `${Number(p.valorDescuento).toFixed(0)}%` : `$${Number(p.valorDescuento).toFixed(2)}`}</td>
                <td className="px-4 py-3 text-sm text-center text-gray-500">
                  {p.fechaInicio ? new Date(p.fechaInicio).toLocaleDateString() : '-'} {p.fechaFin ? `→ ${new Date(p.fechaFin).toLocaleDateString()}` : ''}
                </td>
                <td className="px-4 py-3 text-center">
                  <span className={p.activo ? 'badge-success' : 'badge-danger'}>{p.activo ? 'Sí' : 'No'}</span>
                </td>
                <td className="px-4 py-3 text-center">
                  <div className="flex justify-center gap-2">
                    <button onClick={() => openEdit(p)} className="text-primary-600 hover:text-primary-800" title="Editar">
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button onClick={() => { if (confirm('¿Eliminar esta promoción?')) deleteMutation.mutate(p.id); }} className="text-red-600 hover:text-red-800" title="Eliminar">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data && <div className="flex justify-between text-sm text-gray-500">
        <span>Pág {data.page} de {data.totalPages}</span>
        <div className="flex gap-2">
          <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="btn-secondary text-sm">Anterior</button>
          <button onClick={() => setPage((p) => p + 1)} disabled={page >= data.totalPages} className="btn-secondary text-sm">Siguiente</button>
        </div>
      </div>}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 overflow-y-auto py-8">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl p-6 mx-4">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold">{editing ? 'Editar Promoción' : 'Nueva Promoción'}</h2>
              <button onClick={() => { setShowModal(false); setEditing(null); }} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Código</label>
                  <input type="text" className="input-field" required value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.target.value })} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Nombre</label>
                  <input type="text" className="input-field" required value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Tipo Promoción</label>
                  <select className="input-field" value={form.tipoPromocion} onChange={(e) => setForm({ ...form, tipoPromocion: e.target.value })}>
                    <option value="DESCUENTO_PORCENTAJE">% Descuento</option>
                    <option value="DESCUENTO_CLIENTE">Descuento Cliente</option>
                    <option value="VOLUMEN">Volumen</option>
                    <option value="PAQUETE">Paquete</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Tipo Descuento</label>
                  <select className="input-field" value={form.tipoDescuento} onChange={(e) => setForm({ ...form, tipoDescuento: e.target.value })}>
                    <option value="PORCENTAJE">Porcentaje</option>
                    <option value="MONTO">Monto</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Valor Descuento</label>
                  <input type="number" step="0.01" className="input-field" required value={form.valorDescuento} onChange={(e) => setForm({ ...form, valorDescuento: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Prioridad</label>
                  <input type="number" className="input-field" value={form.prioridad} onChange={(e) => setForm({ ...form, prioridad: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Fecha Inicio</label>
                  <input type="date" className="input-field" value={form.fechaInicio} onChange={(e) => setForm({ ...form, fechaInicio: e.target.value })} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Fecha Fin</label>
                  <input type="date" className="input-field" value={form.fechaFin} onChange={(e) => setForm({ ...form, fechaFin: e.target.value })} />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="aplicaTodosProductos" checked={form.aplicaTodosProductos} onChange={(e) => setForm({ ...form, aplicaTodosProductos: e.target.checked })} className="rounded border-gray-300" />
                <label htmlFor="aplicaTodosProductos" className="text-sm text-gray-700">Aplica a todos los productos</label>
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="aplicaTodosClientes" checked={form.aplicaTodosClientes} onChange={(e) => setForm({ ...form, aplicaTodosClientes: e.target.checked })} className="rounded border-gray-300" />
                <label htmlFor="aplicaTodosClientes" className="text-sm text-gray-700">Aplica a todos los clientes</label>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Descripción</label>
                <textarea className="input-field" rows={2} value={form.descripcion} onChange={(e) => setForm({ ...form, descripcion: e.target.value })} />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => { setShowModal(false); setEditing(null); }} className="btn-secondary">Cancelar</button>
                <button type="submit" className="btn-primary" disabled={createMutation.isPending || updateMutation.isPending}>
                  {editing ? 'Guardar Cambios' : 'Crear Promoción'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
