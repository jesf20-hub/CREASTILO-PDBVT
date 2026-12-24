import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { purchasesApi } from '@/services/api';
import { errorDe, leer } from '@/pages/products/captura';
import toast from 'react-hot-toast';

const pesos = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 4 });

/** Por qué no se puede recibir con ese costo. Vacío no es 0: en 0 es una bonificación. */
function errorCosto(item: any): string | null {
  if (!item.cantidadAceptar) return null;
  if (!item.costo.trim()) return 'Escribe el costo; si es bonificación, pon 0';
  const leido = leer(item.costo);
  return typeof leido === 'string' ? leido : null;
}

export default function PurchaseReceivePage() {
  const [ordenId, setOrdenId] = useState<number | ''>('');
  const [factura, setFactura] = useState('');
  const [items, setItems] = useState<any[]>([]);
  const queryClient = useQueryClient();

  const { data: ordenes } = useQuery({
    queryKey: ['purchase-orders-pending'],
    queryFn: () => purchasesApi.orders({ estatus: 'APROBADA,RECIBIDA_PARCIAL', limit: 50 }).then((r) => r.data),
  });

  const { data: ordenDetail } = useQuery({
    queryKey: ['purchase-order', ordenId],
    queryFn: () => purchasesApi.getOrder(Number(ordenId)).then((r) => r.data),
    enabled: !!ordenId,
  });

  const receiveMutation = useMutation({
    mutationFn: (data: any) => purchasesApi.receive(data),
    onSuccess: () => { toast.success('Recepción registrada'); setItems([]); setOrdenId(''); setFactura(''); queryClient.invalidateQueries({ queryKey: ['purchase-orders-pending'] }); },
    onError: (err: any) => toast.error(errorDe(err)),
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
      costoOrden: Number(d.costoUnitario),
      costo: String(Number(d.costoUnitario)),
      loteNumero: '',
    })));
  };

  const cambiarCosto = (idx: number, costo: string) => setItems(items.map((i, n) => (n === idx ? { ...i, costo } : i)));

  const handleReceive = () => {
    if (!ordenId || items.length === 0) return toast.error('Complete los datos');
    // Lo que no llegó se queda en 0 y no se manda: la orden sigue abierta para recibirlo después.
    const llegaron = items.filter((i) => i.cantidadAceptar > 0);
    if (llegaron.length === 0) return toast.error('Captura al menos una cantidad a recibir');
    const malo = items.find(errorCosto);
    if (malo) return toast.error(`Revisa el costo de ${malo.descripcion}`);
    const sinCosto = items.filter((i) => i.cantidadAceptar > 0 && leer(i.costo) === 0).map((i) => i.descripcion);
    if (sinCosto.length && !window.confirm(
      `¿Recibir con costo $0 (bonificación)?\n${sinCosto.join('\n')}\n\nEl costo guardado del proveedor no cambia.`,
    )) return;
    receiveMutation.mutate({
      ordenCompraId: Number(ordenId),
      facturaProveedor: factura,
      items: llegaron.map((i) => ({ productoId: i.productoId, cantidadRecibida: i.cantidadAceptar, cantidadAceptada: i.cantidadAceptar, costoUnitario: leer(i.costo), loteNumero: i.loteNumero })),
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
              <thead className="bg-gray-50"><tr><th className="text-left py-2 px-2">Producto</th><th className="w-20 text-center py-2">Ordenado</th><th className="w-20 text-center py-2">Recibido</th><th className="w-20 text-center py-2">A Recibir</th><th className="w-36 text-left py-2 px-2">Costo sin IVA</th><th className="w-28 py-2">Lote</th></tr></thead>
              <tbody>
                {items.map((item, idx) => {
                  const error = errorCosto(item);
                  return (
                  <tr key={item.productoId} className="border-t">
                    <td className="py-2 px-2">{item.descripcion}</td>
                    <td className="py-2 text-center">{item.cantidadOrdenada}</td>
                    <td className="py-2 text-center text-gray-500">{item.cantidadRecibida}</td>
                    <td className="py-2"><input type="number" aria-label={`A recibir de ${item.descripcion}`} min="0" max={item.cantidadPendiente} value={item.cantidadAceptar} onChange={(e) => { const newItems = [...items]; newItems[idx].cantidadAceptar = parseFloat(e.target.value) || 0; setItems(newItems); }} className="input-field w-20 text-center text-sm" /></td>
                    <td className="py-2 px-2 align-top">
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Costo sin IVA de ${item.descripcion}`}
                        aria-invalid={!!error}
                        value={item.costo}
                        onChange={(e) => cambiarCosto(idx, e.target.value)}
                        className={`input-field w-32 text-right text-sm ${error ? 'border-red-500 dark:border-red-500' : ''}`}
                      />
                      {error && <p role="alert" className="mt-1 text-xs text-red-700 dark:text-red-300">{error}</p>}
                      {!error && leer(item.costo) !== item.costoOrden && (
                        <p className="mt-1 text-xs font-medium text-yellow-800 dark:text-yellow-300">En la orden: {pesos.format(item.costoOrden)}</p>
                      )}
                    </td>
                    <td className="py-2"><input type="text" placeholder="Lote" value={item.loteNumero} onChange={(e) => { const newItems = [...items]; newItems[idx].loteNumero = e.target.value; setItems(newItems); }} className="input-field text-sm" /></td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">Costo por unidad de medida del producto, sin IVA. Este costo quedará guardado para el proveedor.</p>
            <button onClick={handleReceive} className="btn-primary mt-4" disabled={receiveMutation.isPending}>
              {receiveMutation.isPending ? 'Procesando...' : 'Registrar Recepción'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
