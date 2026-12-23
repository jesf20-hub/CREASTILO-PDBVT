import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { purchasesApi, providersApi, productsApi, warehousesApi } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { Plus, Search, Zap } from 'lucide-react';
import toast from 'react-hot-toast';

export default function PurchaseOrdersPage() {
  const [showForm, setShowForm] = useState(false);
  const [proveedorId, setProveedorId] = useState<number | ''>('');
  const [almacenId, setAlmacenId] = useState<number | ''>('');
  const [orderItems, setOrderItems] = useState<any[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [page, setPage] = useState(1);
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);

  const { data } = useQuery({
    queryKey: ['purchase-orders', page],
    queryFn: () => purchasesApi.orders({ page, limit: 20 }).then((r) => r.data),
  });

  const { data: providers } = useQuery({ queryKey: ['providers'], queryFn: () => providersApi.list({ limit: 100 }).then((r) => r.data) });
  const { data: warehouses } = useQuery({ queryKey: ['warehouses'], queryFn: () => warehousesApi.list().then((r) => r.data) });
  const { data: products } = useQuery({
    queryKey: ['products-search-oc', productSearch],
    queryFn: () => productsApi.list({ search: productSearch, limit: 10 }).then((r) => r.data),
    enabled: productSearch.length > 1,
  });

  const createMutation = useMutation({
    mutationFn: (data: any) => purchasesApi.createOrder(data),
    onSuccess: () => { toast.success('Orden creada'); setShowForm(false); setOrderItems([]); setProveedorId(''); setAlmacenId(''); queryClient.invalidateQueries({ queryKey: ['purchase-orders'] }); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const approveMutation = useMutation({
    mutationFn: (id: number) => purchasesApi.approveOrder(id),
    onSuccess: () => { toast.success('Orden aprobada'); queryClient.invalidateQueries({ queryKey: ['purchase-orders'] }); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const cancelMutation = useMutation({
    mutationFn: ({ id, motivo }: { id: number; motivo: string }) => purchasesApi.cancelOrder(id, motivo),
    onSuccess: () => { toast.success('Orden cancelada'); queryClient.invalidateQueries({ queryKey: ['purchase-orders'] }); setDetail(null); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const autoPoMutation = useMutation({
    mutationFn: (data: { sucursalId: number; almacenId: number }) => purchasesApi.autoGenerate(data),
    onSuccess: (res: any) => {
      const r = res.data || res;
      toast.success(r.mensaje || `${r.ordenesGeneradas} OC generadas`);
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error al generar OC'),
  });

  const handleAutoGenerate = () => {
    if (!almacenId) return toast.error('Seleccione un almacén destino primero');
    autoPoMutation.mutate({ sucursalId: user?.sucursalId || 1, almacenId: Number(almacenId) });
  };

  const [detail, setDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadDetail = async (id: number) => {
    setDetailLoading(true);
    try {
      const { data } = await purchasesApi.getOrder(id);
      setDetail(data);
    } catch (err: any) {
      toast.error('Error al cargar detalle');
    } finally {
      setDetailLoading(false);
    }
  };

  const addItem = (p: any) => {
    if (orderItems.find((i) => i.productoId === p.id)) return toast.error('Producto ya agregado');
    setOrderItems([...orderItems, { productoId: p.id, descripcion: p.descripcionCorta, cantidad: 1, costoUnitario: Number(p.precioCompra), iva: p.iva != null ? Number(p.iva) : 16 }]);
    setProductSearch('');
  };

  const total = orderItems.reduce((s, i) => s + i.cantidad * i.costoUnitario * (1 + i.iva / 100), 0);

  const handleCreate = () => {
    if (!proveedorId || !almacenId || orderItems.length === 0) return toast.error('Complete todos los datos');
    createMutation.mutate({ proveedorId: Number(proveedorId), almacenDestinoId: Number(almacenId), sucursalId: user?.sucursalId || 1, items: orderItems.map((i) => ({ productoId: i.productoId, cantidad: i.cantidad, costoUnitario: i.costoUnitario, iva: i.iva })) });
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Órdenes de Compra</h1>
        <div className="flex gap-2">
          <button
            onClick={handleAutoGenerate}
            disabled={autoPoMutation.isPending}
            className="btn-secondary flex items-center gap-2 text-sm"
            title="Generar órdenes de compra para productos bajo punto de reorden"
          >
            <Zap className="w-4 h-4" />
            {autoPoMutation.isPending ? 'Generando...' : 'Generar OC Automáticas'}
          </button>
          <button onClick={() => setShowForm(!showForm)} className="btn-primary flex items-center gap-2"><Plus className="w-4 h-4" /> Nueva Orden</button>
        </div>
      </div>

      {showForm && (
        <div className="card space-y-4">
          <h3 className="font-semibold">Nueva Orden de Compra</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <select value={proveedorId} onChange={(e) => setProveedorId(e.target.value ? Number(e.target.value) : '')} className="input-field">
              <option value="">Seleccionar proveedor</option>
              {providers?.data?.map((p: any) => <option key={p.id} value={p.id}>{p.razonSocial}</option>)}
            </select>
            <select value={almacenId} onChange={(e) => setAlmacenId(e.target.value ? Number(e.target.value) : '')} className="input-field">
              <option value="">Almacén destino</option>
              {warehouses?.map((w: any) => <option key={w.id} value={w.id}>{w.nombre}</option>)}
            </select>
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

          {orderItems.length > 0 && (
            <div>
              <table className="w-full text-sm">
                <thead><tr className="border-b"><th className="text-left py-2">Producto</th><th className="w-20 text-center">Cant</th><th className="w-28 text-right">Costo</th><th className="w-20 text-right">IVA%</th><th className="w-28 text-right">Total</th><th className="w-10"></th></tr></thead>
                <tbody>
                  {orderItems.map((item) => (
                    <tr key={item.productoId} className="border-b">
                      <td className="py-2">{item.descripcion}</td>
                      <td className="py-2"><input type="number" min="1" value={item.cantidad} onChange={(e) => setOrderItems(orderItems.map((i) => i.productoId === item.productoId ? { ...i, cantidad: parseFloat(e.target.value) || 1 } : i))} className="input-field w-16 text-center text-sm" /></td>
                      <td className="py-2"><input type="number" step="0.01" value={item.costoUnitario} onChange={(e) => setOrderItems(orderItems.map((i) => i.productoId === item.productoId ? { ...i, costoUnitario: parseFloat(e.target.value) || 0 } : i))} className="input-field w-24 text-right text-sm" /></td>
                      <td className="py-2 text-right">{item.iva}%</td>
                      <td className="py-2 text-right font-medium">${(item.cantidad * item.costoUnitario * (1 + item.iva / 100)).toFixed(2)}</td>
                      <td className="py-2"><button onClick={() => setOrderItems(orderItems.filter((i) => i.productoId !== item.productoId))} className="text-red-500 text-xs">Eliminar</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="text-right font-bold mt-2">Total: ${total.toFixed(2)}</div>
            </div>
          )}

          <button onClick={handleCreate} className="btn-primary" disabled={createMutation.isPending}>{createMutation.isPending ? 'Creando...' : 'Crear Orden'}</button>
        </div>
      )}

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Folio</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Proveedor</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Destino</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Estatus</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Total</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Fecha</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {data?.data?.map((o: any) => (
              <tr key={o.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 text-sm font-mono">{o.folio}</td>
                <td className="px-4 py-3 text-sm">{o.proveedor?.razonSocial}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{o.almacenDestino?.nombre}</td>
                <td className="px-4 py-3 text-center">
                  <span className={({
                    BORRADOR: 'badge-gray', PENDIENTE_APROBACION: 'badge-warning',
                    APROBADA: 'badge-info', RECIBIDA_PARCIAL: 'badge-info',
                    RECIBIDA_TOTAL: 'badge-success', CANCELADA: 'badge-danger',
                  } as Record<string, string>)[o.estatus] || 'badge-gray'}>{o.estatus.replace(/_/g, ' ')}</span>
                </td>
                <td className="px-4 py-3 text-sm text-right font-medium">${Number(o.total).toFixed(2)}</td>
                <td className="px-4 py-3 text-sm text-right text-gray-500">{new Date(o.createdAt).toLocaleDateString()}</td>
                <td className="px-4 py-3 text-center">
                  <div className="flex justify-center gap-1">
                    <button onClick={() => loadDetail(o.id)} className="text-xs btn-secondary py-1">Ver</button>
                    {o.estatus === 'PENDIENTE_APROBACION' && (
                      <button onClick={() => approveMutation.mutate(o.id)} className="text-xs btn-primary py-1">Aprobar</button>
                    )}
                    {!['CANCELADA', 'RECIBIDA_TOTAL'].includes(o.estatus) && (
                      <button onClick={() => { if (!confirm('¿Cancelar esta orden de compra?')) return; const m = prompt('Motivo de cancelación:'); if (m) cancelMutation.mutate({ id: o.id, motivo: m }); }} className="text-xs bg-red-500 text-white px-2 py-1 rounded hover:bg-red-600">Cancelar</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data && (
        <div className="flex justify-between items-center text-sm text-gray-500">
          <span>{(data.total || 0)} registros | Página {page} de {data.totalPages || 1}</span>
          <div className="flex gap-2">
            <button onClick={() => setPage(Math.max(1, page - 1))} disabled={page <= 1} className="btn-secondary text-xs py-1 px-3 disabled:opacity-40">Anterior</button>
            <button onClick={() => setPage(Math.min(data.totalPages || 1, page + 1))} disabled={page >= (data.totalPages || 1)} className="btn-secondary text-xs py-1 px-3 disabled:opacity-40">Siguiente</button>
          </div>
        </div>
      )}
      {detail && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setDetail(null)}>
          <div className="bg-white rounded-xl p-6 w-full max-w-3xl max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-4">Orden: {detail.folio}</h3>
            {detailLoading ? <p className="text-gray-400">Cargando...</p> : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div><span className="text-gray-500">Proveedor:</span> {detail.proveedor?.razonSocial}</div>
                  <div><span className="text-gray-500">RFC:</span> {detail.proveedor?.rfc}</div>
                  <div><span className="text-gray-500">Almacén Destino:</span> {detail.almacenDestino?.nombre}</div>
                  <div><span className="text-gray-500">Estatus:</span> {detail.estatus}</div>
                  <div><span className="text-gray-500">Creado por:</span> {detail.creadoPorUsr?.nombre} {detail.creadoPorUsr?.apellidos}</div>
                  <div><span className="text-gray-500">Fecha:</span> {new Date(detail.createdAt).toLocaleDateString()}</div>
                  {detail.motivoCancelacion && <div className="col-span-2"><span className="text-gray-500">Motivo Cancelación:</span> {detail.motivoCancelacion}</div>}
                </div>
                <table className="w-full text-sm">
                  <thead><tr className="border-b"><th className="text-left py-2">Producto</th><th className="text-right py-2">Cant</th><th className="text-right py-2">Costo</th><th className="text-right py-2">Subtotal</th><th className="text-right py-2">Total</th></tr></thead>
                  <tbody>
                    {detail.detalles?.map((d: any) => (
                      <tr key={d.id} className="border-b">
                        <td className="py-2">{d.producto?.descripcionCorta}</td>
                        <td className="py-2 text-right">{Number(d.cantidadOrdenada)}</td>
                        <td className="py-2 text-right">${Number(d.costoUnitario).toFixed(2)}</td>
                        <td className="py-2 text-right">${Number(d.subtotal).toFixed(2)}</td>
                        <td className="py-2 text-right font-medium">${Number(d.total).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="text-right font-bold text-lg">Total: ${Number(detail.total).toFixed(2)}</div>
                <button onClick={() => setDetail(null)} className="btn-secondary mt-2">Cerrar</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
