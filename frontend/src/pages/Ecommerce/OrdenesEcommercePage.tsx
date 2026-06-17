import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import { Search, CheckCircle, Eye, X, ShoppingCart } from 'lucide-react';
import toast from 'react-hot-toast';

export default function OrdenesEcommercePage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [estatusFilter, setEstatusFilter] = useState('');
  const [detail, setDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['ecommerce-ordenes', page, estatusFilter],
    queryFn: () => api.get('/ecommerce/ordenes', { params: { page, limit: 20, estatus: estatusFilter || undefined } }).then((r) => r.data),
  });

  const confirmMutation = useMutation({
    mutationFn: (id: number) => api.post(`/ecommerce/ordenes/${id}/confirmar`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ecommerce-ordenes'] });
      toast.success('Orden confirmada');
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error al confirmar'),
  });

  const loadDetail = async (id: number) => {
    setDetailLoading(true);
    try {
      const { data } = await api.get(`/ecommerce/ordenes/${id}`);
      setDetail(data);
    } catch (err: any) {
      toast.error('Error al cargar detalle');
    } finally {
      setDetailLoading(false);
    }
  };

  const ordenes = Array.isArray(data?.data) ? data.data : data?.data || [];

  const ESTATUS_BADGE: Record<string, string> = {
    PENDIENTE: 'badge-warning',
    CONFIRMADA: 'badge-info',
    ENVIADA: 'badge-info',
    ENTREGADA: 'badge-success',
    CANCELADA: 'badge-danger',
    PAGADA: 'badge-success',
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title flex items-center gap-2"><ShoppingCart className="w-6 h-6" /> Ordenes E-commerce</h1>
      </div>

      <div className="flex gap-4 items-center">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <select
            className="input-field pl-10"
            value={estatusFilter}
            onChange={(e) => { setEstatusFilter(e.target.value); setPage(1); }}
          >
            <option value="">Todos los estatus</option>
            <option value="PENDIENTE">Pendiente</option>
            <option value="CONFIRMADA">Confirmada</option>
            <option value="ENVIADA">Enviada</option>
            <option value="ENTREGADA">Entregada</option>
            <option value="CANCELADA">Cancelada</option>
            <option value="PAGADA">Pagada</option>
          </select>
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Folio</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Cliente Temporal</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Email</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Total</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Estatus</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Fecha</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Accion</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr><td colSpan={7} className="text-center py-8 text-gray-400">Cargando...</td></tr>
            ) : ordenes.length === 0 ? (
              <tr><td colSpan={7} className="text-center py-8 text-gray-400">Sin ordenes de e-commerce</td></tr>
            ) : (
              ordenes.map((o: any) => (
                <tr key={o.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm font-mono">{o.folio || `#${o.id}`}</td>
                  <td className="px-4 py-3 text-sm">{o.clienteTemporal || '-'}</td>
                  <td className="px-4 py-3 text-sm text-gray-500">{o.email || '-'}</td>
                  <td className="px-4 py-3 text-sm text-right font-medium">${Number(o.total || 0).toLocaleString()}</td>
                  <td className="px-4 py-3 text-center">
                    <span className={ESTATUS_BADGE[o.estatus] || 'badge-gray'}>
                      {(o.estatus || '').replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm text-right text-gray-500">
                    {o.createdAt ? new Date(o.createdAt).toLocaleDateString() : '-'}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <div className="flex justify-center gap-2">
                      <button onClick={() => loadDetail(o.id)} className="btn-secondary text-xs py-1 flex items-center gap-1">
                        <Eye className="w-3 h-3" /> Ver
                      </button>
                      {o.estatus === 'PENDIENTE' && (
                        <button
                          onClick={() => { if (confirm('¿Confirmar esta orden?')) confirmMutation.mutate(o.id); }}
                          disabled={confirmMutation.isPending}
                          className="btn-primary text-xs py-1 flex items-center gap-1"
                        >
                          <CheckCircle className="w-3 h-3" /> Confirmar
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {data && (
        <div className="flex justify-between items-center text-sm text-gray-500">
          <span>{(data.total || 0)} registros | Pagina {page} de {data.totalPages || 1}</span>
          <div className="flex gap-2">
            <button onClick={() => setPage(Math.max(1, page - 1))} disabled={page <= 1} className="btn-secondary text-xs py-1 px-3 disabled:opacity-40">Anterior</button>
            <button onClick={() => setPage(Math.min(data.totalPages || 1, page + 1))} disabled={page >= (data.totalPages || 1)} className="btn-secondary text-xs py-1 px-3 disabled:opacity-40">Siguiente</button>
          </div>
        </div>
      )}

      {detail && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setDetail(null)}>
          <div className="bg-white rounded-xl p-6 w-full max-w-3xl max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-semibold text-lg">Orden: {detail.folio || `#${detail.id}`}</h3>
              <button onClick={() => setDetail(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            {detailLoading ? (
              <p className="text-gray-400 text-center py-8">Cargando...</p>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div><span className="text-gray-500">Cliente:</span> {detail.clienteTemporal || detail.cliente?.nombre || '-'}</div>
                  <div><span className="text-gray-500">Email:</span> {detail.email || '-'}</div>
                  <div><span className="text-gray-500">Telefono:</span> {detail.telefono || '-'}</div>
                  <div><span className="text-gray-500">Estatus:</span> {detail.estatus}</div>
                  <div><span className="text-gray-500">Direccion:</span> {detail.direccionEnvio || '-'}</div>
                  <div><span className="text-gray-500">Fecha:</span> {detail.createdAt ? new Date(detail.createdAt).toLocaleString() : '-'}</div>
                  {detail.notas && <div className="col-span-2"><span className="text-gray-500">Notas:</span> {detail.notas}</div>}
                </div>
                <h4 className="font-medium text-sm">Productos</h4>
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b">
                    <tr>
                      <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">Producto</th>
                      <th className="text-right py-2 px-3 text-xs font-medium text-gray-500">Cantidad</th>
                      <th className="text-right py-2 px-3 text-xs font-medium text-gray-500">Precio</th>
                      <th className="text-right py-2 px-3 text-xs font-medium text-gray-500">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {(detail.items || detail.detalles || []).map((item: any, idx: number) => (
                      <tr key={item.id || idx} className="hover:bg-gray-50">
                        <td className="py-2 px-3">{item.producto?.descripcionCorta || item.descripcion || item.nombre || '-'}</td>
                        <td className="py-2 px-3 text-right">{item.cantidad}</td>
                        <td className="py-2 px-3 text-right">${Number(item.precioUnitario || item.precio || 0).toFixed(2)}</td>
                        <td className="py-2 px-3 text-right font-medium">${Number(item.total || 0).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="text-right font-bold text-lg">
                  Total: ${Number(detail.total || 0).toLocaleString()}
                </div>
                <button onClick={() => setDetail(null)} className="btn-secondary">Cerrar</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

