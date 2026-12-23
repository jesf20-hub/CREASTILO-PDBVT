import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { cotizacionesApi, productsApi, clientsApi } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { Plus, Search, FileText, ShoppingCart, Printer, X, Calendar, Clock, AlertTriangle, ChevronLeft, ChevronRight, Filter, PenLine } from 'lucide-react';
import toast from 'react-hot-toast';
import { exportToPdf } from '@/services/pdf';
import SignaturePad from '@/components/ui/SignaturePad';
import { usePreciosLista } from '@/hooks/usePreciosLista';
import { tasaIva } from '@/lib/iva';

const STATUS_OPTIONS = [
  { value: '', label: 'Todos los estatus' },
  { value: 'ACTIVA', label: 'Activas' },
  { value: 'VENCIDA', label: 'Vencidas' },
  { value: 'CONVERTIDA', label: 'Convertidas' },
];

function formatCurrency(n: number) {
  return `$${n.toFixed(2)}`;
}

function getFechaVencimiento(cotizacion: any): Date {
  if (cotizacion.fechaVencimiento) return new Date(cotizacion.fechaVencimiento);
  return new Date(new Date(cotizacion.fechaCotizacion).getTime() + (cotizacion.validezDias || 7) * 86400000);
}

export default function CotizacionesPage() {
  const [page, setPage] = useState(1);
  const [estatusFilter, setEstatusFilter] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [showDetail, setShowDetail] = useState<any>(null);
  const [showSignature, setShowSignature] = useState(false);
  const [signatureCotizacionId, setSignatureCotizacionId] = useState<number | null>(null);
  const [formCliente, setFormCliente] = useState<number | ''>('');
  const [formValidez, setFormValidez] = useState(7);
  const [formObservaciones, setFormObservaciones] = useState('');
  const [formItems, setFormItems] = useState<any[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);

  const queryParams: any = { page, limit: 20 };
  if (estatusFilter) queryParams.estatus = estatusFilter;

  const { data, isLoading } = useQuery({
    queryKey: ['cotizaciones', page, estatusFilter],
    queryFn: () => cotizacionesApi.list(queryParams).then((r) => r.data),
  });

  const { data: clients } = useQuery({
    queryKey: ['clients'],
    queryFn: () => clientsApi.list({ limit: 200 }).then((r) => r.data),
  });

  const { data: products } = useQuery({
    queryKey: ['products-cot', productSearch],
    queryFn: () => productsApi.list({ search: productSearch, limit: 10 }).then((r) => r.data),
    enabled: productSearch.length > 1,
  });

  const createMutation = useMutation({
    mutationFn: (d: any) => cotizacionesApi.create(d),
    onSuccess: () => { toast.success('Cotizacion creada'); resetForm(); queryClient.invalidateQueries({ queryKey: ['cotizaciones'] }); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const convertirMutation = useMutation({
    mutationFn: ({ id, sucursalId }: { id: number; sucursalId: number }) => cotizacionesApi.convertir(id, sucursalId),
    onSuccess: () => { toast.success('Cotizacion convertida a venta'); setShowDetail(null); queryClient.invalidateQueries({ queryKey: ['cotizaciones'] }); queryClient.invalidateQueries({ queryKey: ['sales'] }); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const resetForm = () => {
    setShowForm(false);
    setFormCliente('');
    setFormValidez(7);
    setFormObservaciones('');
    setFormItems([]);
    setProductSearch('');
  };

  const addItem = (p: any) => {
    if (formItems.find((i) => i.productoId === p.id)) return toast.error('Producto ya agregado');
    setFormItems([...formItems, {
      productoId: p.id,
      descripcion: p.descripcionCorta,
      cantidad: 1,
      precioUnitario: Number(p.precioMenudeo),
      descuento: 0,
      iva: tasaIva(p),
    }]);
    setProductSearch('');
  };

  const updateItem = (productoId: number, field: string, value: number) => {
    setFormItems(formItems.map((i) => i.productoId === productoId ? { ...i, [field]: value, ...(field === 'precioUnitario' ? { precioManual: true, origenPrecio: 'Precio a mano' } : {}) } : i));
  };

  // Precio de la lista del cliente según la cantidad (ADR-014).
  usePreciosLista(formCliente === '' ? null : Number(formCliente), formItems, setFormItems);

  const removeItem = (productoId: number) => {
    setFormItems(formItems.filter((i) => i.productoId !== productoId));
  };

  const itemSubtotal = (item: any) => item.cantidad * item.precioUnitario;
  const itemDescuento = (item: any) => itemSubtotal(item) * (item.descuento / 100);
  const itemTotal = (item: any) => (itemSubtotal(item) - itemDescuento(item)) * (1 + item.iva / 100);
  const formSubtotal = formItems.reduce((s, i) => s + itemSubtotal(i), 0);
  const formDescuentoTotal = formItems.reduce((s, i) => s + itemDescuento(i), 0);
  const formTotal = formItems.reduce((s, i) => s + itemTotal(i), 0);

  const handleCreate = () => {
    if (!formCliente || formItems.length === 0) return toast.error('Complete los datos del cliente y al menos un producto');
    createMutation.mutate({
      clienteId: Number(formCliente),
      sucursalId: user?.sucursalId || 1,
      validezDias: formValidez,
      observaciones: formObservaciones,
      items: formItems.map((i) => ({
        productoId: i.productoId,
        cantidad: i.cantidad,
        precioUnitario: i.precioUnitario,
        descuento: i.descuento,
        iva: i.iva,
      })),
    });
  };

  const handleSaveSignature = (dataUrl: string) => {
    setShowSignature(false);
    if (signatureCotizacionId) {
      toast.success(`Firma guardada para cotizacion #${signatureCotizacionId}`);
      setSignatureCotizacionId(null);
    }
    console.log('Firma capturada (base64 PNG):', dataUrl.substring(0, 50) + '...');
  };

  const handlePrintPdf = (cotizacion: any) => {
    const items = cotizacion.detalles || [];
    const rows = items.map((d: any, idx: number) => `
      <tr>
        <td>${idx + 1}</td>
        <td>${d.producto?.descripcionCorta || '-'}</td>
        <td class="text-right">${Number(d.cantidad).toFixed(2)}</td>
        <td class="text-right">${formatCurrency(Number(d.precioUnitario))}</td>
        <td class="text-right">${Number(d.descuento || 0).toFixed(2)}%</td>
        <td class="text-right">${formatCurrency(Number(d.subtotal))}</td>
        <td class="text-right">${formatCurrency(Number(d.total))}</td>
      </tr>
    `).join('');

    const content = `
      <div style="max-width:800px;margin:0 auto;">
        <div style="display:flex;justify-content:space-between;align-items:start;margin-bottom:20px;">
          <div>
            <h1 style="color:#1d4ed8;margin:0;font-size:24px;">COTIZACION</h1>
            <p style="margin:4px 0;font-size:14px;color:#666;">Folio: ${cotizacion.folio}</p>
            <p style="margin:4px 0;font-size:14px;color:#666;">Fecha: ${new Date(cotizacion.fechaCotizacion).toLocaleDateString('es-MX', { day: '2-digit', month: 'long', year: 'numeric' })}</p>
          </div>
          <div style="text-align:right;">
            <p style="margin:4px 0;font-size:14px;color:#666;">Validez: ${cotizacion.validezDias} dias</p>
            <p style="margin:4px 0;font-size:14px;color:#666;">Vence: ${getFechaVencimiento(cotizacion).toLocaleDateString('es-MX', { day: '2-digit', month: 'long', year: 'numeric' })}</p>
          </div>
        </div>
        <div style="border:1px solid #e5e7eb;border-radius:8px;padding:16px;margin-bottom:20px;">
          <h3 style="margin:0 0 8px;color:#374151;">Cliente</h3>
          <p style="margin:2px 0;font-size:14px;"><strong>${cotizacion.cliente?.razonSocial || '-'}</strong></p>
          <p style="margin:2px 0;font-size:14px;">RFC: ${cotizacion.cliente?.rfc || '-'}</p>
          ${cotizacion.cliente?.telefono ? `<p style="margin:2px 0;font-size:14px;">Tel: ${cotizacion.cliente.telefono}</p>` : ''}
          ${cotizacion.cliente?.email ? `<p style="margin:2px 0;font-size:14px;">Email: ${cotizacion.cliente.email}</p>` : ''}
        </div>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Producto</th>
              <th class="text-right">Cantidad</th>
              <th class="text-right">P. Unitario</th>
              <th class="text-right">Desc. %</th>
              <th class="text-right">Subtotal</th>
              <th class="text-right">Total</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
        <div style="text-align:right;margin-top:16px;font-size:18px;font-weight:bold;">
          Total: ${formatCurrency(Number(cotizacion.total))}
        </div>
        ${cotizacion.observaciones ? `
        <div style="margin-top:20px;padding:12px;background:#f9fafb;border-radius:8px;">
          <p style="margin:0;font-size:13px;color:#666;"><strong>Observaciones:</strong> ${cotizacion.observaciones}</p>
        </div>` : ''}
      </div>
    `;

    exportToPdf(`Cotizacion ${cotizacion.folio}`, content);
  };

  const getValidezBadge = (cotizacion: any) => {
    if (cotizacion.estatus !== 'ACTIVA') return null;
    const diasRestantes = Math.ceil((getFechaVencimiento(cotizacion).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    if (diasRestantes <= 0) return <span className="badge-danger flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> Vencida</span>;
    if (diasRestantes <= 3) return <span className="badge-warning flex items-center gap-1"><Clock className="w-3 h-3" /> {diasRestantes}d rest.</span>;
    return <span className="badge-success flex items-center gap-1"><Calendar className="w-3 h-3" /> {diasRestantes}d rest.</span>;
  };

  const getEstatusBadge = (estatus: string) => {
    const styles: Record<string, string> = {
      ACTIVA: 'badge-success',
      VENCIDA: 'badge-danger',
      CONVERTIDA: 'badge-info',
    };
    const labels: Record<string, string> = {
      ACTIVA: 'Activa',
      VENCIDA: 'Vencida',
      CONVERTIDA: 'Convertida',
    };
    return <span className={styles[estatus] || 'badge-gray'}>{labels[estatus] || estatus}</span>;
  };

  const totalPages = data?.meta?.totalPages || 1;

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Cotizaciones</h1>
        <button onClick={() => setShowForm(true)} className="btn-primary flex items-center gap-2">
          <Plus className="w-4 h-4" /> Nueva Cotizacion
        </button>
      </div>

      <div className="flex items-center gap-3">
        <div className="relative flex items-center">
          <Filter className="w-4 h-4 text-gray-400 absolute left-3" />
          <select
            value={estatusFilter}
            onChange={(e) => { setEstatusFilter(e.target.value); setPage(1); }}
            className="input-field pl-9 w-48 text-sm"
          >
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Folio</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Cliente</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Estatus</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Validez</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Total</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Fecha</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="animate-pulse">
                  {Array.from({ length: 7 }).map((_, j) => (
                    <td key={j} className="px-4 py-3"><div className="h-4 bg-gray-200 rounded w-3/4" /></td>
                  ))}
                </tr>
              ))
            ) : data?.data?.length ? (
              data.data.map((c: any) => (
                <tr key={c.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm font-mono font-medium">{c.folio}</td>
                  <td className="px-4 py-3 text-sm max-w-[200px] truncate">{c.cliente?.razonSocial}</td>
                  <td className="px-4 py-3 text-center">{getEstatusBadge(c.estatus)}</td>
                  <td className="px-4 py-3 text-center">{getValidezBadge(c)}</td>
                  <td className="px-4 py-3 text-sm text-right font-medium">{formatCurrency(Number(c.total))}</td>
                  <td className="px-4 py-3 text-sm text-right text-gray-500">{new Date(c.fechaCotizacion).toLocaleDateString('es-MX')}</td>
                  <td className="px-4 py-3 text-center">
                    <button
                      onClick={async () => { try { const r = await cotizacionesApi.get(c.id); setShowDetail(r.data); } catch { toast.error('Error al cargar'); } }}
                      className="text-xs btn-secondary py-1"
                    >
                      <FileText className="w-3 h-3 inline mr-1" />Ver
                    </button>
                  </td>
                </tr>
              ))
            ) : (
              <tr><td colSpan={7} className="px-4 py-12 text-center text-gray-400">No se encontraron cotizaciones</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <span className="text-sm text-gray-500">
            Pagina {page} de {totalPages} ({data?.meta?.total || 0} resultados)
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="btn-secondary flex items-center gap-1 text-sm disabled:opacity-50"
            >
              <ChevronLeft className="w-4 h-4" /> Anterior
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="btn-secondary flex items-center gap-1 text-sm disabled:opacity-50"
            >
              Siguiente <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* NEW COTIZACION MODAL */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={resetForm}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="sticky top-0 bg-white border-b px-6 py-4 flex items-center justify-between z-10">
              <h3 className="text-lg font-semibold">Nueva Cotizacion</h3>
              <button onClick={resetForm} className="p-2 hover:bg-gray-100 rounded-lg"><X className="w-5 h-5" /></button>
            </div>

            <div className="p-6 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Cliente</label>
                  <select
                    value={formCliente}
                    onChange={(e) => setFormCliente(e.target.value ? Number(e.target.value) : '')}
                    className="input-field"
                  >
                    <option value="">Seleccionar cliente...</option>
                    {clients?.data?.map((c: any) => (
                      <option key={c.id} value={c.id}>{c.razonSocial} {c.rfc ? `(${c.rfc})` : ''}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Validez (dias)</label>
                  <input
                    type="number" min={1} max={365}
                    value={formValidez}
                    onChange={(e) => setFormValidez(Math.max(1, Number(e.target.value)))}
                    className="input-field"
                  />
                </div>
                <div className="flex items-end">
                  <p className="text-sm text-gray-400">Vence aprox: {new Date(Date.now() + formValidez * 86400000).toLocaleDateString('es-MX')}</p>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Observaciones</label>
                <textarea
                  value={formObservaciones}
                  onChange={(e) => setFormObservaciones(e.target.value)}
                  rows={2}
                  className="input-field"
                  placeholder="Notas o condiciones de la cotizacion..."
                />
              </div>

              <div className="border-t pt-4">
                <label className="block text-sm font-medium text-gray-700 mb-2">Buscar Productos</label>
                <div className="relative">
                  <input
                    type="text"
                    placeholder="Escriba para buscar producto..."
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    className="input-field pl-10"
                  />
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  {productSearch && products?.data && (
                    <div className="absolute z-20 bg-white border rounded-lg shadow-lg max-h-48 overflow-y-auto w-full mt-1">
                      {products.data.map((p: any) => (
                        <button
                          key={p.id}
                          onClick={() => addItem(p)}
                          className="w-full text-left px-4 py-2.5 hover:bg-primary-50 text-sm flex justify-between items-center border-b last:border-0"
                        >
                          <div>
                            <span className="font-medium">{p.descripcionCorta}</span>
                            {p.codigoBarras && <span className="text-gray-400 text-xs ml-2">{p.codigoBarras}</span>}
                          </div>
                          <span className="text-primary-600 font-medium">{formatCurrency(Number(p.precioMenudeo))}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {formItems.length > 0 && (
                <div className="border rounded-lg overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 border-b">
                      <tr>
                        <th className="text-left px-3 py-2.5 text-xs font-medium text-gray-500 uppercase">Producto</th>
                        <th className="w-20 text-center px-2 py-2.5 text-xs font-medium text-gray-500 uppercase">Cant</th>
                        <th className="w-28 text-right px-2 py-2.5 text-xs font-medium text-gray-500 uppercase">P. Unitario</th>
                        <th className="w-20 text-right px-2 py-2.5 text-xs font-medium text-gray-500 uppercase">Desc. %</th>
                        <th className="w-24 text-right px-2 py-2.5 text-xs font-medium text-gray-500 uppercase">IVA%</th>
                        <th className="w-28 text-right px-2 py-2.5 text-xs font-medium text-gray-500 uppercase">Total</th>
                        <th className="w-10 px-2 py-2.5"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {formItems.map((item) => (
                        <tr key={item.productoId} className="border-b last:border-0 hover:bg-gray-50">
                          <td className="px-3 py-2 text-sm">{item.descripcion}</td>
                          <td className="px-2 py-2">
                            <input
                              type="number" min="0.01" step="0.01"
                              value={item.cantidad}
                              onChange={(e) => updateItem(item.productoId, 'cantidad', parseFloat(e.target.value) || 0)}
                              className="input-field w-full text-center text-sm py-1"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="number" min="0" step="0.01"
                              value={item.precioUnitario}
                              onChange={(e) => updateItem(item.productoId, 'precioUnitario', parseFloat(e.target.value) || 0)}
                              className="input-field w-full text-right text-sm py-1"
                            />
                            {item.origenPrecio && <div className="text-[10px] text-primary-600 text-right truncate" title={item.origenPrecio}>{item.origenPrecio}</div>}
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="number" min="0" max="100" step="0.01"
                              value={item.descuento}
                              onChange={(e) => updateItem(item.productoId, 'descuento', parseFloat(e.target.value) || 0)}
                              className="input-field w-full text-right text-sm py-1"
                            />
                          </td>
                          <td className="px-2 py-2 text-right text-sm">{item.iva}%</td>
                          <td className="px-2 py-2 text-right font-medium text-sm">{formatCurrency(itemTotal(item))}</td>
                          <td className="px-2 py-2 text-center">
                            <button onClick={() => removeItem(item.productoId)} className="text-red-500 hover:text-red-700 p-1"><X className="w-3.5 h-3.5" /></button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="bg-gray-50 border-t px-4 py-3 space-y-1">
                    <div className="flex justify-between text-sm text-gray-500">
                      <span>Subtotal</span><span>{formatCurrency(formSubtotal)}</span>
                    </div>
                    {formDescuentoTotal > 0 && (
                      <div className="flex justify-between text-sm text-red-500">
                        <span>Descuento</span><span>-{formatCurrency(formDescuentoTotal)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-lg font-bold text-gray-900 border-t pt-2">
                      <span>Total</span><span>{formatCurrency(formTotal)}</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button onClick={resetForm} className="btn-secondary">Cancelar</button>
                <button
                  onClick={handleCreate}
                  className="btn-primary flex items-center gap-2"
                  disabled={createMutation.isPending || !formCliente || formItems.length === 0}
                >
                  {createMutation.isPending ? 'Creando...' : (
                    <>
                      <FileText className="w-4 h-4" /> Crear Cotizacion
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SIGNATURE PAD MODAL */}
      {showSignature && (
        <SignaturePad
          onSave={handleSaveSignature}
          onClose={() => { setShowSignature(false); setSignatureCotizacionId(null); }}
        />
      )}

      {/* DETAIL MODAL */}
      {showDetail && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setShowDetail(null)}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="sticky top-0 bg-white border-b px-6 py-4 flex items-center justify-between z-10">
              <div>
                <h3 className="text-lg font-semibold">Cotizacion {showDetail.folio}</h3>
                <p className="text-sm text-gray-400">{new Date(showDetail.fechaCotizacion).toLocaleDateString('es-MX', { day: '2-digit', month: 'long', year: 'numeric' })}</p>
              </div>
              <button onClick={() => setShowDetail(null)} className="p-2 hover:bg-gray-100 rounded-lg"><X className="w-5 h-5" /></button>
            </div>

            <div className="p-6 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-gray-50 rounded-lg p-4">
                <div>
                  <p className="text-xs text-gray-400 uppercase font-medium">Cliente</p>
                  <p className="text-sm font-medium">{showDetail.cliente?.razonSocial}</p>
                  {showDetail.cliente?.rfc && <p className="text-xs text-gray-500">RFC: {showDetail.cliente.rfc}</p>}
                </div>
                <div>
                  <p className="text-xs text-gray-400 uppercase font-medium">Estatus</p>
                  <div className="mt-1">{getEstatusBadge(showDetail.estatus)}</div>
                </div>
                <div>
                  <p className="text-xs text-gray-400 uppercase font-medium">Validez</p>
                  <p className="text-sm">
                    {showDetail.validezDias} dias
                    <span className="text-gray-400 text-xs ml-1">
                      (vence {getFechaVencimiento(showDetail).toLocaleDateString('es-MX')})
                    </span>
                  </p>
                  {showDetail.estatus === 'ACTIVA' && (
                    <div className="mt-1">{getValidezBadge(showDetail)}</div>
                  )}
                </div>
              </div>

              {showDetail.observaciones && (
                <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 text-sm text-yellow-800">
                  <strong>Observaciones:</strong> {showDetail.observaciones}
                </div>
              )}

              <div className="border rounded-lg overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b">
                    <tr>
                      <th className="text-left px-3 py-2.5 text-xs font-medium text-gray-500 uppercase">Producto</th>
                      <th className="text-right px-3 py-2.5 text-xs font-medium text-gray-500 uppercase">Cant</th>
                      <th className="text-right px-3 py-2.5 text-xs font-medium text-gray-500 uppercase">P. Unit</th>
                      <th className="text-right px-3 py-2.5 text-xs font-medium text-gray-500 uppercase">Desc</th>
                      <th className="text-right px-3 py-2.5 text-xs font-medium text-gray-500 uppercase">Subtotal</th>
                      <th className="text-right px-3 py-2.5 text-xs font-medium text-gray-500 uppercase">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {showDetail.detalles?.map((d: any) => (
                      <tr key={d.id} className="border-b last:border-0">
                        <td className="px-3 py-2.5 text-sm">{d.producto?.descripcionCorta}</td>
                        <td className="px-3 py-2.5 text-sm text-right">{Number(d.cantidad).toFixed(2)}</td>
                        <td className="px-3 py-2.5 text-sm text-right">{formatCurrency(Number(d.precioUnitario))}</td>
                        <td className="px-3 py-2.5 text-sm text-right">{Number(d.descuento || 0).toFixed(2)}%</td>
                        <td className="px-3 py-2.5 text-sm text-right">{formatCurrency(Number(d.subtotal))}</td>
                        <td className="px-3 py-2.5 text-sm text-right font-medium">{formatCurrency(Number(d.total))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="bg-gray-50 border-t px-4 py-3 flex justify-between items-center">
                  <span className="text-sm text-gray-500">{showDetail.detalles?.length || 0} productos</span>
                  <span className="text-xl font-bold">{formatCurrency(Number(showDetail.total))}</span>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  onClick={() => { setSignatureCotizacionId(showDetail.id); setShowSignature(true); }}
                  className="btn-secondary flex items-center gap-2"
                >
                  <PenLine className="w-4 h-4" /> Firmar
                </button>
                <button
                  onClick={() => handlePrintPdf(showDetail)}
                  className="btn-secondary flex items-center gap-2"
                >
                  <Printer className="w-4 h-4" /> Imprimir PDF
                </button>
                {showDetail.estatus === 'ACTIVA' && (
                  <button
                    onClick={() => convertirMutation.mutate({ id: showDetail.id, sucursalId: user?.sucursalId || 1 })}
                    disabled={convertirMutation.isPending}
                    className="btn-primary flex items-center gap-2"
                  >
                    <ShoppingCart className="w-4 h-4" />
                    {convertirMutation.isPending ? 'Convirtiendo...' : 'Convertir a Venta'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
