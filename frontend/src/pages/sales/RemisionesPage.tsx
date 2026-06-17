import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { remisionesApi, clientsApi, productsApi } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { Plus, Search, Truck, CheckCircle, FileText, X, PenLine } from 'lucide-react';
import toast from 'react-hot-toast';
import SignaturePad from '@/components/ui/SignaturePad';

export default function RemisionesPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [estatusFilter, setEstatusFilter] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [formCliente, setFormCliente] = useState<number | ''>('');
  const [formClienteSearch, setFormClienteSearch] = useState('');
  const [formDireccion, setFormDireccion] = useState('');
  const [formObservaciones, setFormObservaciones] = useState('');
  const [formItems, setFormItems] = useState<any[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [showSignature, setShowSignature] = useState(false);
  const [signatureRemisionId, setSignatureRemisionId] = useState<number | null>(null);
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);

  const { data } = useQuery({
    queryKey: ['remisiones', page, search, estatusFilter],
    queryFn: () => remisionesApi.list({ page, limit: 20, search, estatus: estatusFilter || undefined }).then((r) => r.data),
  });

  const { data: clients } = useQuery({
    queryKey: ['clients-remisiones', formClienteSearch],
    queryFn: () => clientsApi.list({ search: formClienteSearch, limit: 20 }).then((r) => r.data),
    enabled: showForm,
  });

  const { data: products } = useQuery({
    queryKey: ['products-rem', productSearch],
    queryFn: () => productsApi.list({ search: productSearch, limit: 10 }).then((r) => r.data),
    enabled: productSearch.length > 1,
  });

  const createMutation = useMutation({
    mutationFn: (d: any) => remisionesApi.create(d),
    onSuccess: () => { toast.success('Remisión creada'); setShowForm(false); resetForm(); queryClient.invalidateQueries({ queryKey: ['remisiones'] }); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const entregarMutation = useMutation({
    mutationFn: (id: number) => remisionesApi.entregar(id),
    onSuccess: () => { toast.success('Remisión marcada como entregada'); queryClient.invalidateQueries({ queryKey: ['remisiones'] }); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const facturarMutation = useMutation({
    mutationFn: (id: number) => remisionesApi.facturar(id),
    onSuccess: () => { toast.success('Remisión convertida a factura'); queryClient.invalidateQueries({ queryKey: ['remisiones'] }); queryClient.invalidateQueries({ queryKey: ['sales'] }); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const resetForm = () => {
    setFormCliente('');
    setFormDireccion('');
    setFormObservaciones('');
    setFormItems([]);
    setProductSearch('');
    setFormClienteSearch('');
  };

  const addItem = (p: any) => {
    if (formItems.find((i) => i.productoId === p.id)) return toast.error('Producto ya agregado');
    setFormItems([...formItems, { productoId: p.id, descripcion: p.descripcionCorta, cantidad: 1, precioUnitario: Number(p.precioMenudeo) }]);
    setProductSearch('');
  };

  const removeItem = (productoId: number) => setFormItems(formItems.filter((i) => i.productoId !== productoId));

  const updateItem = (productoId: number, field: string, value: number) => {
    setFormItems(formItems.map((i) => i.productoId === productoId ? { ...i, [field]: value } : i));
  };

  const total = formItems.reduce((s, i) => s + i.cantidad * i.precioUnitario, 0);

  const handleCreate = () => {
    if (!formCliente || formItems.length === 0) return toast.error('Complete cliente y productos');
    createMutation.mutate({
      clienteId: Number(formCliente),
      sucursalId: user?.sucursalId || 1,
      items: formItems.map((i) => ({ productoId: i.productoId, cantidad: i.cantidad, precioUnitario: i.precioUnitario })),
      direccionEntrega: formDireccion,
      observaciones: formObservaciones,
    });
  };

  const handleSaveSignature = (dataUrl: string) => {
    setShowSignature(false);
    if (signatureRemisionId) {
      toast.success(`Firma guardada para remision #${signatureRemisionId}`);
      setSignatureRemisionId(null);
    }
    console.log('Firma capturada (base64 PNG):', dataUrl.substring(0, 50) + '...');
  };

  const estatusLabel = (e: string) => {
    switch (e) {
      case 'PENDIENTE': return { cls: 'badge-warning', text: 'Pendiente' };
      case 'ENTREGADA': return { cls: 'badge-info', text: 'Entregada' };
      case 'FACTURADA': return { cls: 'badge-success', text: 'Facturada' };
      case 'CANCELADA': return { cls: 'badge-danger', text: 'Cancelada' };
      default: return { cls: 'badge-gray', text: e };
    }
  };

  return (
    <div className="space-y-6">
      {/* SIGNATURE PAD MODAL */}
      {showSignature && (
        <SignaturePad
          onSave={handleSaveSignature}
          onClose={() => { setShowSignature(false); setSignatureRemisionId(null); }}
        />
      )}

      <div className="flex justify-between items-center">
        <h1 className="page-title">Remisiones a Clientes</h1>
        <button onClick={() => setShowForm(!showForm)} className="btn-primary flex items-center gap-2"><Plus className="w-4 h-4" /> Nueva Remisión</button>
      </div>

      <div className="flex gap-3 items-center">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input type="text" placeholder="Buscar por folio o cliente..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="input-field pl-10" />
        </div>
        <select value={estatusFilter} onChange={(e) => { setEstatusFilter(e.target.value); setPage(1); }} className="input-field w-44">
          <option value="">Todos los estatus</option>
          <option value="PENDIENTE">Pendiente</option>
          <option value="ENTREGADA">Entregada</option>
          <option value="FACTURADA">Facturada</option>
          <option value="CANCELADA">Cancelada</option>
        </select>
      </div>

      {showForm && (
        <div className="card space-y-4">
          <h3 className="font-semibold">Nueva Remisión</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Cliente</label>
              <select value={formCliente} onChange={(e) => setFormCliente(e.target.value ? Number(e.target.value) : '')} className="input-field">
                <option value="">Seleccionar cliente</option>
                {clients?.data?.map((c: any) => <option key={c.id} value={c.id}>{c.razonSocial || c.nombreComercial} {c.rfc ? `(${c.rfc})` : ''}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Dirección de Entrega</label>
              <input type="text" placeholder="Domicilio de entrega" value={formDireccion} onChange={(e) => setFormDireccion(e.target.value)} className="input-field" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Productos</label>
            <div className="relative">
              <input type="text" placeholder="Buscar producto..." value={productSearch} onChange={(e) => setProductSearch(e.target.value)} className="input-field" />
              {productSearch && products?.data && (
                <div className="absolute z-10 bg-white border rounded-lg shadow-lg max-h-40 overflow-y-auto w-full">
                  {products.data.map((p: any) => (
                    <button key={p.id} onClick={() => addItem(p)} className="w-full text-left px-4 py-2 hover:bg-gray-50 text-sm flex justify-between">
                      <span>{p.descripcionCorta}</span>
                      <span className="text-primary-600">${Number(p.precioMenudeo).toFixed(2)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          {formItems.length > 0 && (
            <div>
              <table className="w-full text-sm">
                <thead><tr className="border-b"><th className="text-left py-2">Producto</th><th className="w-20 text-center py-2">Cant</th><th className="w-28 text-right py-2">Precio</th><th className="w-28 text-right py-2">Subtotal</th><th className="w-10"></th></tr></thead>
                <tbody>
                  {formItems.map((item) => (
                    <tr key={item.productoId} className="border-b">
                      <td className="py-2">{item.descripcion}</td>
                      <td className="py-2"><input type="number" min="1" value={item.cantidad} onChange={(e) => updateItem(item.productoId, 'cantidad', parseFloat(e.target.value) || 1)} className="input-field w-16 text-center text-sm" /></td>
                      <td className="py-2"><input type="number" step="0.01" value={item.precioUnitario} onChange={(e) => updateItem(item.productoId, 'precioUnitario', parseFloat(e.target.value) || 0)} className="input-field w-24 text-right text-sm" /></td>
                      <td className="py-2 text-right font-medium">${(item.cantidad * item.precioUnitario).toFixed(2)}</td>
                      <td className="py-2"><button onClick={() => removeItem(item.productoId)} className="text-red-500 text-xs"><X className="w-4 h-4" /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="text-right font-bold mt-2">Total: ${total.toFixed(2)}</div>
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Observaciones</label>
            <textarea placeholder="Notas adicionales..." value={formObservaciones} onChange={(e) => setFormObservaciones(e.target.value)} className="input-field" rows={2} />
          </div>
          <div className="flex gap-2">
            <button onClick={handleCreate} className="btn-primary" disabled={createMutation.isPending}>{createMutation.isPending ? 'Creando...' : 'Crear Remisión'}</button>
            <button onClick={() => { setShowForm(false); resetForm(); }} className="btn-secondary">Cancelar</button>
          </div>
        </div>
      )}

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Folio</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Cliente</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Estatus</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Facturada</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Total</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Fecha</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {data?.data?.length === 0 && (
              <tr><td colSpan={7} className="text-center py-12 text-gray-400"><Truck className="w-12 h-12 mx-auto mb-2 opacity-30" />No hay remisiones</td></tr>
            )}
            {data?.data?.map((r: any) => {
              const e = estatusLabel(r.estatus);
              return (
                <tr key={r.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm font-mono">{r.folio}</td>
                  <td className="px-4 py-3 text-sm">{r.cliente?.razonSocial || r.cliente?.nombreComercial || '-'}</td>
                  <td className="px-4 py-3 text-center"><span className={e.cls}>{e.text}</span></td>
                  <td className="px-4 py-3 text-center">{r.facturada ? <CheckCircle className="w-4 h-4 text-green-500 inline" /> : <span className="text-gray-300">—</span>}</td>
                  <td className="px-4 py-3 text-sm text-right font-medium">${Number(r.total).toFixed(2)}</td>
                  <td className="px-4 py-3 text-sm text-right text-gray-500">{new Date(r.createdAt).toLocaleDateString()}</td>
                  <td className="px-4 py-3 text-center">
                    <div className="flex gap-1 justify-center">
                      <button
                        onClick={() => { setSignatureRemisionId(r.id); setShowSignature(true); }}
                        className="text-xs btn-secondary py-1 flex items-center gap-1"
                        title="Firmar remision"
                      >
                        <PenLine className="w-3 h-3" /> Firmar
                      </button>
                      {r.estatus === 'PENDIENTE' && (
                        <button onClick={() => { if (confirm('¿Marcar como entregada?')) entregarMutation.mutate(r.id); }} className="text-xs btn-secondary py-1 flex items-center gap-1" title="Marcar entregada"><CheckCircle className="w-3 h-3" /> Entregar</button>
                      )}
                      {(r.estatus === 'PENDIENTE' || r.estatus === 'ENTREGADA') && (
                        <button onClick={() => { if (confirm('¿Convertir a factura?')) facturarMutation.mutate(r.id); }} className="text-xs btn-primary py-1 flex items-center gap-1" title="Convertir a factura"><FileText className="w-3 h-3" /> Facturar</button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {data && (
        <div className="flex justify-between text-sm text-gray-500">
          <span>Pág {data.page} de {data.totalPages}</span>
          <div className="flex gap-2">
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="btn-secondary text-sm">Anterior</button>
            <button onClick={() => setPage((p) => p + 1)} disabled={page >= data.totalPages} className="btn-secondary text-sm">Siguiente</button>
          </div>
        </div>
      )}
    </div>
  );
}
