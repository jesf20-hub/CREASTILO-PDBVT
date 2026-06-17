import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { purchasesApi, warehousesApi } from '@/services/api';
import toast from 'react-hot-toast';

export default function PurchaseReceivePage() {
  const [ordenId, setOrdenId] = useState<number | ''>('');
  const [factura, setFactura] = useState('');
  const [items, setItems] = useState<any[]>([]);
  const queryClient = useQueryClient();

  const { data: ordenes } = useQuery({
    queryKey: ['purchase-orders-pending'],
    queryFn: () => purchasesApi.orders({ estatus: 'APROBADA', limit: 50 }).then((r) => r.data),
  });

  const { data: ordenDetail } = useQuery({
    queryKey: ['purchase-order', ordenId],
    queryFn: () => purchasesApi.getOrder(Number(ordenId)).then((r) => r.data),
    enabled: !!ordenId,
  });

  const receiveMutation = useMutation({
    mutationFn: (data: any) => purchasesApi.receive(data),
    onSuccess: () => { toast.success('Recepción registrada'); setItems([]); setOrdenId(''); setFactura(''); queryClient.invalidateQueries({ queryKey: ['purchase-orders-pending'] }); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const loadOrder = () => {
    if (!ordenDetail?.detalles) return;
    setItems(ordenDetail.detalles.map((d: any) => ({
      productoId: d.productoId,
      descripcion: d.producto?.descripcionCorta || '',
      cantidadOrdenada: Number(d.cantidadOrdenada),
      cantidadRecibida: Number(d.cantidadRecibida),
      cantidadPendiente: Number(d.cantidadOrdenada) - Number(d.cantidadRecibida),
      cantidadAceptar: Math.max(0, Number(d.cantidadOrdenada) - Number(d.cantidadRecibida)),
      costoUnitario: Number(d.costoUnitario),
      loteNumero: '',
    })));
  };

  const handleReceive = () => {
    if (!ordenId || items.length === 0) return toast.error('Complete los datos');
    receiveMutation.mutate({
      ordenCompraId: Number(ordenId),
      facturaProveedor: factura,
      items: items.map((i) => ({ productoId: i.productoId, cantidadRecibida: i.cantidadAceptar, cantidadAceptada: i.cantidadAceptar, costoUnitario: i.costoUnitario, loteNumero: i.loteNumero })),
    });
  };

  return (
    <div className="space-y-6">
      <h1 className="page-title">Recepción de Mercancía</h1>

      <div className="card space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <select value={ordenId} onChange={(e) => { setOrdenId(e.target.value ? Number(e.target.value) : ''); setItems([]); }} className="input-field">
            <option value="">Seleccionar orden aprobada</option>
            {ordenes?.data?.map((o: any) => <option key={o.id} value={o.id}>{o.folio} - {o.proveedor?.razonSocial} (${Number(o.total).toFixed(2)})</option>)}
          </select>
          <input type="text" placeholder="Factura proveedor" value={factura} onChange={(e) => setFactura(e.target.value)} className="input-field" />
        </div>

        {ordenId && !items.length && (
          <button onClick={loadOrder} className="btn-secondary">Cargar productos pendientes</button>
        )}

        {items.length > 0 && (
          <div>
            <table className="w-full text-sm">
              <thead className="bg-gray-50"><tr><th className="text-left py-2 px-2">Producto</th><th className="w-20 text-center py-2">Ordenado</th><th className="w-20 text-center py-2">Recibido</th><th className="w-20 text-center py-2">A Recibir</th><th className="w-28 py-2">Lote</th></tr></thead>
              <tbody>
                {items.map((item, idx) => (
                  <tr key={item.productoId} className="border-t">
                    <td className="py-2 px-2">{item.descripcion}</td>
                    <td className="py-2 text-center">{item.cantidadOrdenada}</td>
                    <td className="py-2 text-center text-gray-500">{item.cantidadRecibida}</td>
                    <td className="py-2"><input type="number" min="0" max={item.cantidadPendiente} value={item.cantidadAceptar} onChange={(e) => { const newItems = [...items]; newItems[idx].cantidadAceptar = parseFloat(e.target.value) || 0; setItems(newItems); }} className="input-field w-20 text-center text-sm" /></td>
                    <td className="py-2"><input type="text" placeholder="Lote" value={item.loteNumero} onChange={(e) => { const newItems = [...items]; newItems[idx].loteNumero = e.target.value; setItems(newItems); }} className="input-field text-sm" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button onClick={handleReceive} className="btn-primary mt-4" disabled={receiveMutation.isPending}>
              {receiveMutation.isPending ? 'Procesando...' : 'Registrar Recepción'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
