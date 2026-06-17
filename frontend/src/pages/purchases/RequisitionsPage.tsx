import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { requisitionsApi, providersApi, productsApi, warehousesApi } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { ClipboardList, Plus, Send, CheckCircle, XCircle } from 'lucide-react';
import toast from 'react-hot-toast';

export default function RequisitionsPage() {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [page, setPage] = useState(1);
  const [proveedorId, setProveedorId] = useState<number | ''>('');
  const [almacenDestinoId, setAlmacenDestinoId] = useState<number | ''>('');
  const [prioridad, setPrioridad] = useState('NORMAL');
  const [fechaRequerida, setFechaRequerida] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [items, setItems] = useState<any[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const user = useAuthStore((s) => s.user);

  const { data } = useQuery({
    queryKey: ['requisitions', page],
    queryFn: () => requisitionsApi.list({ page, limit: 20 }).then((r) => r.data),
  });

  const { data: providers } = useQuery({ queryKey: ['providers'], queryFn: () => providersApi.list({ limit: 100 }).then((r) => r.data) });
  const { data: warehouses } = useQuery({ queryKey: ['warehouses'], queryFn: () => warehousesApi.list().then((r) => r.data) });
  const { data: products } = useQuery({
    queryKey: ['products-search-req', productSearch],
    queryFn: () => productsApi.list({ search: productSearch, limit: 10 }).then((r) => r.data),
    enabled: productSearch.length > 1,
  });

  const createMutation = useMutation({
    mutationFn: (data: any) => requisitionsApi.create(data),
    onSuccess: () => { toast.success('Solicitud creada'); resetForm(); queryClient.invalidateQueries({ queryKey: ['requisitions'] }); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const submitMutation = useMutation({
    mutationFn: (id: number) => requisitionsApi.submit(id),
    onSuccess: () => { toast.success('Solicitud enviada a aprobación'); queryClient.invalidateQueries({ queryKey: ['requisitions'] }); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const approveMutation = useMutation({
    mutationFn: (id: number) => requisitionsApi.approve(id),
    onSuccess: () => { toast.success('Solicitud aprobada'); queryClient.invalidateQueries({ queryKey: ['requisitions'] }); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, motivo }: { id: number; motivo: string }) => requisitionsApi.reject(id, motivo),
    onSuccess: () => { toast.success('Solicitud rechazada'); queryClient.invalidateQueries({ queryKey: ['requisitions'] }); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const resetForm = () => {
    setShowForm(false); setProveedorId(''); setAlmacenDestinoId(''); setPrioridad('NORMAL');
    setFechaRequerida(''); setObservaciones(''); setItems([]);
  };

  const addItem = (p: any) => {
    if (items.find((i) => i.productoId === p.id)) return toast.error('Producto ya agregado');
    setItems([...items, { productoId: p.id, descripcion: p.descripcionCorta, cantidadSolicitada: 1, costoEstimado: Number(p.precioCompra) }]);
    setProductSearch('');
  };

  const handleCreate = () => {
    if (!almacenDestinoId || items.length === 0) return toast.error('Complete los datos');
    createMutation.mutate({ proveedorId: proveedorId || null, almacenDestinoId: Number(almacenDestinoId), sucursalId: user?.sucursalId || 1, prioridad, fechaRequerida: fechaRequerida || null, observaciones, items: items.map((i) => ({ productoId: i.productoId, cantidadSolicitada: i.cantidadSolicitada, costoEstimado: i.costoEstimado })) });
  };

  const estatusBadge: Record<string, string> = {
    BORRADOR: 'badge-gray', PENDIENTE_APROBACION: 'badge-warning',
    APROBADA: 'badge-success', RECHAZADA: 'badge-danger', CANCELADA: 'badge-danger',
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title flex items-center gap-2"><ClipboardList className="w-6 h-6" /> Solicitudes de Compra</h1>
        <button onClick={() => setShowForm(!showForm)} className="btn-primary flex items-center gap-2"><Plus className="w-4 h-4" /> Nueva Solicitud</button>
      </div>

      {showForm && (
        <div className="card space-y-4">
          <h3 className="font-semibold">Nueva Solicitud de Compra</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <select value={proveedorId} onChange={(e) => setProveedorId(e.target.value ? Number(e.target.value) : '')} className="input-field">
              <option value="">Proveedor (opcional)</option>
              {providers?.data?.map((p: any) => <option key={p.id} value={p.id}>{p.razonSocial}</option>)}
            </select>
            <select value={almacenDestinoId} onChange={(e) => setAlmacenDestinoId(e.target.value ? Number(e.target.value) : '')} className="input-field">
              <option value="">Almacén destino *</option>
              {warehouses?.map((w: any) => <option key={w.id} value={w.id}>{w.nombre}</option>)}
            </select>
            <select value={prioridad} onChange={(e) => setPrioridad(e.target.value)} className="input-field">
              <option value="NORMAL">Normal</option>
              <option value="URGENTE">Urgente</option>
              <option value="BAJA">Baja</option>
            </select>
            <input type="date" value={fechaRequerida} onChange={(e) => setFechaRequerida(e.target.value)} className="input-field" placeholder="Fecha requerida" />
            <input type="text" placeholder="Observaciones" value={observaciones} onChange={(e) => setObservaciones(e.target.value)} className="input-field md:col-span-2" />
          </div>

          <div className="relative">
            <input type="text" placeholder="Buscar producto para agregar..." value={productSearch} onChange={(e) => setProductSearch(e.target.value)} className="input-field" />
            {productSearch && products?.data && (
              <div className="absolute z-10 bg-white border rounded-lg shadow-lg max-h-40 overflow-y-auto w-full">
                {products.data.map((p: any) => (
                  <button key={p.id} onClick={() => addItem(p)} className="w-full text-left px-4 py-2 hover:bg-gray-50 text-sm flex justify-between">
                    <span>{p.descripcionCorta}</span>
                    <span className="text-primary-600">${Number(p.precioCompra).toFixed(2)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {items.length > 0 && (
            <div>
              <table className="w-full text-sm">
                <thead><tr className="border-b"><th className="text-left py-2">Producto</th><th className="w-24 text-center">Cant</th><th className="w-28 text-right">Costo Est.</th><th className="w-10"></th></tr></thead>
                <tbody>
                  {items.map((item, idx) => (
                    <tr key={item.productoId} className="border-b">
                      <td className="py-2">{item.descripcion}</td>
                      <td className="py-2"><input type="number" min="1" value={item.cantidadSolicitada} onChange={(e) => { const newItems = [...items]; newItems[idx].cantidadSolicitada = parseFloat(e.target.value) || 1; setItems(newItems); }} className="input-field w-20 text-center text-sm" /></td>
                      <td className="py-2"><input type="number" step="0.01" value={item.costoEstimado} onChange={(e) => { const newItems = [...items]; newItems[idx].costoEstimado = parseFloat(e.target.value) || 0; setItems(newItems); }} className="input-field w-24 text-right text-sm" /></td>
                      <td className="py-2"><button onClick={() => setItems(items.filter((_, i) => i !== idx))} className="text-red-500 text-xs">Eliminar</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <button onClick={handleCreate} className="btn-primary" disabled={createMutation.isPending}>{createMutation.isPending ? 'Creando...' : 'Crear Solicitud'}</button>
        </div>
      )}

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Folio</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Proveedor</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Destino</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Prioridad</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Estatus</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Fecha</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {data?.data?.map((r: any) => (
              <tr key={r.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 text-sm font-mono">{r.folio}</td>
                <td className="px-4 py-3 text-sm">{r.proveedor?.razonSocial || '-'}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{r.almacenDestino?.nombre}</td>
                <td className="px-4 py-3 text-sm">
                  <span className={`${r.prioridad === 'URGENTE' ? 'text-red-600 font-medium' : r.prioridad === 'BAJA' ? 'text-gray-400' : ''}`}>{r.prioridad}</span>
                </td>
                <td className="px-4 py-3 text-center">
                  <span className={estatusBadge[r.estatus] || 'badge-gray'}>{r.estatus.replace(/_/g, ' ')}</span>
                </td>
                <td className="px-4 py-3 text-sm text-right text-gray-500">{new Date(r.createdAt).toLocaleDateString()}</td>
                <td className="px-4 py-3 text-center">
                  <div className="flex justify-center gap-1">
                    {r.estatus === 'BORRADOR' && (
                      <button onClick={() => submitMutation.mutate(r.id)} className="text-xs btn-secondary py-1 flex items-center gap-1" title="Enviar a aprobación">
                        <Send className="w-3 h-3" /> Enviar
                      </button>
                    )}
                    {r.estatus === 'PENDIENTE_APROBACION' && (
                      <>
                        <button onClick={() => approveMutation.mutate(r.id)} className="text-xs bg-green-500 text-white py-1 px-2 rounded flex items-center gap-1">
                          <CheckCircle className="w-3 h-3" /> Aprobar
                        </button>
                        <button onClick={() => { const m = prompt('Motivo de rechazo:'); if (m) rejectMutation.mutate({ id: r.id, motivo: m }); }} className="text-xs bg-red-500 text-white py-1 px-2 rounded flex items-center gap-1">
                          <XCircle className="w-3 h-3" /> Rechazar
                        </button>
                      </>
                    )}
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
    </div>
  );
}
