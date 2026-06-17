import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { inventoryApi, productsApi, warehousesApi } from '@/services/api';
import { Search, ArrowRightLeft, Package, X } from 'lucide-react';
import toast from 'react-hot-toast';

const tipoLabels: Record<string, string> = {
  TRASPASO_ENTRADA: 'Traspaso Entrada',
  TRASPASO_SALIDA: 'Traspaso Salida',
};

const tipoColors: Record<string, string> = {
  TRASPASO_ENTRADA: 'badge-info',
  TRASPASO_SALIDA: 'badge-warning',
};

export default function TraspasosPage() {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [productoId, setProductoId] = useState<number | null>(null);
  const [productSearch, setProductSearch] = useState('');
  const [almacenOrigenId, setAlmacenOrigenId] = useState<number | ''>('');
  const [almacenDestinoId, setAlmacenDestinoId] = useState<number | ''>('');
  const [cantidad, setCantidad] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [page, setPage] = useState(1);

  const { data: movements, isLoading } = useQuery({
    queryKey: ['movements-transfers', page],
    queryFn: () => inventoryApi.movements({ tipoMovimiento: 'TRASPASO_ENTRADA', page, limit: 20 }).then((r) => r.data),
  });

  const { data: warehouses } = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => warehousesApi.list().then((r) => r.data),
  });

  const { data: products } = useQuery({
    queryKey: ['products-search-traspaso', productSearch],
    queryFn: () => productsApi.list({ search: productSearch, limit: 10 }).then((r) => r.data),
    enabled: productSearch.length > 1,
  });

  const transferMutation = useMutation({
    mutationFn: (d: any) => inventoryApi.transfer(d),
    onSuccess: () => {
      toast.success('Traspaso exitoso');
      queryClient.invalidateQueries({ queryKey: ['movements-transfers'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      resetForm();
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error al realizar traspaso'),
  });

  const resetForm = () => {
    setShowForm(false);
    setProductoId(null);
    setProductSearch('');
    setAlmacenOrigenId('');
    setAlmacenDestinoId('');
    setCantidad('');
    setObservaciones('');
  };

  const handleSubmit = () => {
    if (!productoId || !almacenOrigenId || !almacenDestinoId || !cantidad) {
      return toast.error('Complete todos los campos requeridos');
    }
    if (almacenOrigenId === almacenDestinoId) {
      return toast.error('Los almacenes deben ser diferentes');
    }
    transferMutation.mutate({
      productoId,
      almacenOrigenId: Number(almacenOrigenId),
      almacenDestinoId: Number(almacenDestinoId),
      cantidad: parseFloat(cantidad),
      observaciones,
    });
  };

  const selectProduct = (p: any) => {
    setProductoId(p.id);
    setProductSearch(p.descripcionCorta);
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Traspasos entre Almacenes</h1>
        <button onClick={() => setShowForm(!showForm)} className="btn-primary flex items-center gap-2">
          <ArrowRightLeft className="w-4 h-4" /> Nuevo Traspaso
        </button>
      </div>

      {showForm && (
        <div className="card space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="font-semibold">Nuevo Traspaso</h3>
            <button onClick={resetForm} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
          </div>

          <div className="relative">
            <label className="block text-sm font-medium text-gray-700 mb-1">Producto</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                placeholder="Buscar producto..."
                value={productSearch}
                onChange={(e) => { setProductSearch(e.target.value); if (productoId) { setProductoId(null); setProductSearch(''); } }}
                className="input-field pl-10"
              />
              {productSearch && products?.data && (
                <div className="absolute z-10 bg-white border rounded-lg shadow-lg max-h-40 overflow-y-auto w-full mt-1">
                  {products.data.map((p: any) => (
                    <button
                      key={p.id}
                      onClick={() => selectProduct(p)}
                      className="w-full text-left px-4 py-2 hover:bg-gray-50 text-sm flex justify-between"
                    >
                      <span>{p.descripcionCorta}</span>
                      <span className="text-gray-400 font-mono">{p.codigoInterno}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {productoId && <p className="text-xs text-primary-600 mt-1">Producto seleccionado ID: {productoId} - {productSearch}</p>}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Almacén Origen</label>
              <select value={almacenOrigenId} onChange={(e) => setAlmacenOrigenId(e.target.value ? Number(e.target.value) : '')} className="input-field">
                <option value="">Seleccionar origen</option>
                {warehouses?.map((w: any) => <option key={w.id} value={w.id}>{w.nombre}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Almacén Destino</label>
              <select value={almacenDestinoId} onChange={(e) => setAlmacenDestinoId(e.target.value ? Number(e.target.value) : '')} className="input-field">
                <option value="">Seleccionar destino</option>
                {warehouses?.filter((w: any) => w.id !== almacenOrigenId).map((w: any) => <option key={w.id} value={w.id}>{w.nombre}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Cantidad</label>
            <input
              type="number"
              step="0.001"
              min="0.001"
              placeholder="Cantidad a traspasar"
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
              className="input-field"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Observaciones</label>
            <textarea
              placeholder="Observaciones (opcional)"
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              className="input-field"
              rows={2}
            />
          </div>

          <button onClick={handleSubmit} className="btn-primary" disabled={transferMutation.isPending}>
            {transferMutation.isPending ? 'Procesando...' : 'Realizar Traspaso'}
          </button>
        </div>
      )}

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Fecha</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Producto</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Origen</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Destino</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Cantidad</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Observaciones</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr><td colSpan={6} className="text-center py-8 text-gray-400">Cargando...</td></tr>
            ) : movements?.data?.length === 0 ? (
              <tr><td colSpan={6} className="text-center py-8 text-gray-400">
                <Package className="w-12 h-12 mx-auto mb-2 opacity-30" />Sin traspasos registrados
              </td></tr>
            ) : (
              movements?.data?.map((m: any) => (
                <tr key={m.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm text-gray-500">{new Date(m.fechaMovimiento).toLocaleString()}</td>
                  <td className="px-4 py-3 text-sm font-medium">{m.producto?.descripcionCorta}</td>
                  <td className="px-4 py-3 text-sm text-gray-500">{m.almacen?.nombre}</td>
                  <td className="px-4 py-3 text-sm text-gray-500">-</td>
                  <td className="px-4 py-3 text-sm text-right font-medium text-green-600">{Number(m.cantidad).toFixed(2)}</td>
                  <td className="px-4 py-3 text-sm text-gray-400">{m.observaciones || '-'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {movements && (
        <div className="flex justify-between items-center text-sm text-gray-500">
          <span>Página {movements.page} de {movements.totalPages} ({movements.total} registros)</span>
          <div className="flex gap-2">
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="btn-secondary text-sm">Anterior</button>
            <button onClick={() => setPage((p) => p + 1)} disabled={page >= movements.totalPages} className="btn-secondary text-sm">Siguiente</button>
          </div>
        </div>
      )}
    </div>
  );
}
