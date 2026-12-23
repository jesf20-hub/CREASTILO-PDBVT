import { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { salesApi, pospdvApi, motivosApi } from '@/services/api';
import { usePinAutorizacion } from '@/components/ui/PinAutorizacion';
import { useAuthStore } from '@/stores/authStore';
import { useLocation, useNavigate } from 'react-router-dom';
import { Search, Plus, Trash2, X, ShoppingCart, Printer, XCircle, Pause, Play, ArrowDownCircle, ArrowUpCircle, ClipboardList, BarChart3, RotateCcw, HelpCircle, AlertTriangle, Inbox, Scale } from 'lucide-react';
import { abrirCajon as pulsoCajon, esEscritorio, escucharBascula, imprimir, leerEquipo, type EstadoBascula } from '@/lib/hardware';
import type { Lectura } from '@/lib/bascula';
import ExportButton from '@/components/ui/ExportButton';
import toast from 'react-hot-toast';
import { exportToPdf } from '@/services/pdf';
import { useBarcodeScanner } from '@/hooks/useBarcodeScanner';
import { usePreciosLista } from '@/hooks/usePreciosLista';
import { ivaDeRenglones, tasaIva } from '@/lib/iva';

const PAYMENT_METHODS = ['EFECTIVO', 'TARJETA', 'TRANSFERENCIA', 'TARJETA_CREDITO'];

export default function SalesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const searchRef = useRef<HTMLInputElement>(null);
  const initialView = location.pathname === '/sales/history' ? 'list' : 'pos';
  const [view, setView] = useState<'pos' | 'list'>(initialView);
  const [searchTerm, setSearchTerm] = useState('');
  const [items, setItems] = useState<any[]>([]);
  const [clienteId, setClienteId] = useState<number | null>(null);
  const [clienteNombre, setClienteNombre] = useState('');
  const [tipoVenta, setTipoVenta] = useState('CONTADO');
  const [clienteSearch, setClienteSearch] = useState('');
  const [showClientSelector, setShowClientSelector] = useState(false);
  const [payments, setPayments] = useState<{ metodoPago: string; monto: number }[]>([{ metodoPago: 'EFECTIVO', monto: 0 }]);
  const [lastTicket, setLastTicket] = useState<any>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [quickClient, setQuickClient] = useState({ nombre: '', telefono: '' });
  const [showQuickClient, setShowQuickClient] = useState(false);
  const [showRetiro, setShowRetiro] = useState(false);
  const [showEntrada, setShowEntrada] = useState(false);
  const [showDevolucion, setShowDevolucion] = useState(false);
  const [showReporteX, setShowReporteX] = useState(false);
  const [heldSales, setHeldSales] = useState<any[]>([]);
  const [showHeldSales, setShowHeldSales] = useState(false);
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const sucursalId = user?.sucursalId || 1;
  const pin = usePinAutorizacion();
  const [cancelando, setCancelando] = useState<any>(null);
  // Producto por peso esperando sus kilos (báscula o a mano).
  const [pesando, setPesando] = useState<any>(null);

  // Etiquetas de báscula y cajón al cobrar: lo decide la empresa (ADR-014).
  const { data: equipoCfg } = useQuery({
    queryKey: ['equipo-config'],
    queryFn: () => pospdvApi.equipoConfig().then((r) => r.data),
    enabled: view === 'pos',
    staleTime: 5 * 60_000,
  });

  // Corte abierto y efectivo en caja contra el límite (aviso de retiro).
  const { data: efectivo } = useQuery({
    queryKey: ['pos-efectivo', sucursalId],
    queryFn: () => pospdvApi.estadoEfectivo(sucursalId).then((r) => r.data),
    enabled: view === 'pos',
    refetchInterval: 60_000,
  });
  const { data: motivosCancelacion } = useQuery({
    queryKey: ['motivos', 'CANCELACION'],
    queryFn: () => motivosApi.list('CANCELACION').then((r) => r.data),
    enabled: !!cancelando,
  });
  const { data: motivosRetiro } = useQuery({
    queryKey: ['motivos', 'RETIRO'],
    queryFn: () => motivosApi.list('RETIRO').then((r) => r.data),
    enabled: showRetiro,
  });

  useEffect(() => { searchRef.current?.focus(); }, []);
  const leerCodigoRef = useRef<(c: string) => void>(() => {});
  useBarcodeScanner({ onScan: (barcode) => leerCodigoRef.current(barcode) });

  const handleCheckoutRef = useRef<() => void>(() => {});
  const handleHoldRef = useRef<() => void>(() => {});

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === 'F1') { e.preventDefault(); setShowShortcuts(true); }
      if (e.key === 'F2') { e.preventDefault(); searchRef.current?.focus(); }
      if (e.key === 'F3') { e.preventDefault(); setShowClientSelector(true); }
      if (e.key === 'F4') { e.preventDefault(); setShowQuickClient(true); }
      if (e.key === 'F5') { e.preventDefault(); if (items.length > 0 && confirm('¿Limpiar carrito?')) { setItems([]); setPayments([{ metodoPago: 'EFECTIVO', monto: 0 }]); } }
      if (e.key === 'F6') { e.preventDefault(); handleHoldRef.current(); }
      if (e.key === 'F7') { e.preventDefault(); setShowHeldSales(true); loadHeldSales(); }
      // Shift+F8: registrar una merma (como el F8 "Salidas" del CRM; aquí F8 es cobrar). ADR-015.
      if (e.key === 'F8' && e.shiftKey) {
        e.preventDefault();
        if (items.length === 0 || confirm('Hay una venta en curso. ¿Salir a registrar una merma? Pausa la venta (F6) si la quieres conservar.')) navigate('/inventory/mermas?nueva=1');
        return;
      }
      if (e.key === 'F8') { e.preventDefault(); if (items.length > 0) handleCheckoutRef.current(); }
      if (e.key === 'F9') { e.preventDefault(); setShowRetiro(true); }
      if (e.key === 'F10') { e.preventDefault(); setShowEntrada(true); }
      if (e.key === 'F11') { e.preventDefault(); loadReporteX(); }
      if (e.key === 'F12') { e.preventDefault(); setShowDevolucion(true); }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [view, items]);

  const { data: products } = useQuery({
    queryKey: ['pospdv-products-search', searchTerm],
    queryFn: () => pospdvApi.searchProducts(searchTerm).then((r) => ({ data: r.data })),
    enabled: searchTerm.length > 0,
  });

  const { data: fastProducts } = useQuery({
    queryKey: ['pospdv-fast-products'],
    queryFn: () => pospdvApi.fastProducts().then((r) => r.data),
    enabled: view === 'pos',
  });

  const { data: clients } = useQuery({
    queryKey: ['pospdv-clients-search', clienteSearch],
    queryFn: () => pospdvApi.searchClients(clienteSearch).then((r) => r.data),
    enabled: showClientSelector && clienteSearch.length > 0,
  });

  const { data: salesHistory } = useQuery({
    queryKey: ['sales'],
    queryFn: () => salesApi.list({ limit: 20 }).then((r) => r.data),
    enabled: view === 'list',
  });

  const saleMutation = useMutation({
    mutationFn: (data: any) => pospdvApi.createSale(data),
    onSuccess: (res, vars: any) => {
      toast.success('Venta registrada');
      setLastTicket(res.data);
      const equipo = leerEquipo();
      if (equipo.impresionAuto && res.data?.id) imprimirTicket(res.data.id);
      const efectivoCobrado = (vars?.pagos || []).some((p: any) => p.metodoPago === 'EFECTIVO' && p.monto > 0);
      if (equipoCfg?.abrirCajonEfectivo && efectivoCobrado && esEscritorio()) {
        pulsoCajon().catch((e) => toast.error('No abrió el cajón: ' + (e?.message || e)));
      }
      setItems([]); setClienteId(null); setClienteNombre('');
      setPayments([{ metodoPago: 'EFECTIVO', monto: 0 }]);
      queryClient.invalidateQueries({ queryKey: ['sales'] });
      queryClient.invalidateQueries({ queryKey: ['pos-efectivo'] });
    },
    // Margen o crédito: el backend pide PIN; se reintenta la misma venta con él.
    onError: (err: any, vars: any) => {
      if (!pin.solicitar(err, (p) => saleMutation.mutate({ ...vars, pinSupervisor: p }))) {
        toast.error(err.response?.data?.message || 'Error');
      }
    },
  });

  const holdMutation = useMutation({
    mutationFn: (data: any) => pospdvApi.holdSale(data),
    onSuccess: (res) => {
      toast.success('Venta pausada');
      setItems([]); setPayments([{ metodoPago: 'EFECTIVO', monto: 0 }]);
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const cancelMutation = useMutation({
    // Antes mandaba { motivo } y el backend esperaba motivoCancelacion: siempre fallaba con 400.
    mutationFn: ({ id, ...data }: { id: number; motivoId?: number; motivoCancelacion?: string; pinSupervisor?: string }) => salesApi.cancel(id, data),
    onSuccess: () => { toast.success('Venta cancelada'); setCancelando(null); queryClient.invalidateQueries({ queryKey: ['sales'] }); },
    onError: (err: any, vars) => {
      if (!pin.solicitar(err, (p) => cancelMutation.mutate({ ...vars, pinSupervisor: p }))) {
        toast.error(err.response?.data?.message || 'Error al cancelar');
      }
    },
  });

  const retiroMutation = useMutation({
    mutationFn: (data: any) => pospdvApi.retiro(data),
    onSuccess: () => { toast.success('Retiro registrado'); setShowRetiro(false); queryClient.invalidateQueries({ queryKey: ['pos-efectivo'] }); },
    onError: (err: any, vars: any) => {
      if (!pin.solicitar(err, (p) => retiroMutation.mutate({ ...vars, pinSupervisor: p }))) {
        toast.error(err.response?.data?.message || 'Error');
      }
    },
  });

  const entradaMutation = useMutation({
    mutationFn: (data: any) => pospdvApi.entrada(data),
    onSuccess: () => { toast.success('Entrada registrada'); setShowEntrada(false); queryClient.invalidateQueries({ queryKey: ['pos-efectivo'] }); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const quickClientMutation = useMutation({
    mutationFn: (data: any) => pospdvApi.quickClient(data),
    onSuccess: (res: any) => {
      toast.success('Cliente creado');
      setClienteId(res.data.id); setClienteNombre(res.data.razonSocial); setShowQuickClient(false);
      setQuickClient({ nombre: '', telefono: '' });
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const notaMutation = useMutation({
    mutationFn: (data: any) => pospdvApi.notaVenta(data),
    onSuccess: (res: any) => {
      toast.success('Nota de venta: ' + res.data.folio);
      setItems([]); setPayments([{ metodoPago: 'EFECTIVO', monto: 0 }]);
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const loadHeldSales = () => pospdvApi.heldSales().then((r: any) => setHeldSales(r.data || []));
  const loadReporteX = () => pospdvApi.reporteX(sucursalId).then((r: any) => {
    const d = r.data;
    toast.success(`Ventas: $${d.ventas.total} | Retiros: $${d.movimientos.retiros} | Efectivo esperado: $${d.efectivoEsperado}`);
    setShowReporteX(true);
  }).catch(() => {});

  const recallHeld = (holdData: any) => {
    setItems(holdData.items || []);
    setClienteId(holdData.clienteId || null);
    setTipoVenta(holdData.tipoVenta || 'CONTADO');
    setPayments(holdData.pagos || [{ metodoPago: 'EFECTIVO', monto: 0 }]);
    setShowHeldSales(false);
    toast.success('Venta recuperada');
  };

  const handleDevolucion = (ventaId: number, item: any) => {
    pospdvApi.devolucion({ ventaId, items: [{ productoId: item.productoId, cantidad: 1 }], motivo: 'Devolucion en POS' })
      .then((r: any) => {
        // A crédito baja la deuda: el cajero debe saber cuánto efectivo regresar (ADR-016).
        const deuda = Number(r.data?.aplicadoCredito || 0);
        toast.success(deuda > 0
          ? `Devolución procesada: baja $${deuda.toFixed(2)} de la deuda y se regresan $${Number(r.data?.reembolso || 0).toFixed(2)}`
          : 'Devolucion procesada');
      })
      .catch((err: any) => toast.error(err.response?.data?.message || 'Error'));
  };

  // Precio de la lista del cliente según la cantidad (ADR-014).
  usePreciosLista(clienteId, items, setItems);

  const subtotal = items.reduce((s, i) => s + i.cantidad * i.precioUnitario - i.descuento, 0);
  const iva = ivaDeRenglones(items);
  const total = subtotal + iva;
  const descuentoTotal = items.reduce((s, i) => s + (i.descuento || 0), 0);
  const paidTotal = payments.reduce((s, p) => s + (p.monto || 0), 0);
  const cashPayments = payments.filter((p) => p.metodoPago === 'EFECTIVO');
  const cashTotal = cashPayments.reduce((s, p) => s + (p.monto || 0), 0);
  const nonCashTotal = paidTotal - cashTotal;
  const remainingAfterNonCash = Math.max(0, total - nonCashTotal);
  const cambio = Math.max(0, cashTotal - remainingAfterNonCash);
  const remaining = Math.max(0, total - paidTotal);

  // Sin cantidad, un producto por peso pide sus kilos; con cantidad (etiqueta de báscula) entra directo.
  const addItem = (product: any, cantidad?: number) => {
    if (cantidad == null && product.ventaPorPeso) { setPesando(product); setSearchTerm(''); return; }
    const n = cantidad ?? 1;
    setItems((prev) => {
      const existing = prev.find((i) => i.productoId === product.id);
      if (existing) return prev.map((i) => i.productoId === product.id ? { ...i, cantidad: Math.round((i.cantidad + n) * 1000) / 1000 } : i);
      return [...prev, { productoId: product.id, descripcion: product.descripcionCorta, cantidad: n, precioUnitario: Number(product.precioMenudeo), descuento: 0, iva: tasaIva(product) }];
    });
    setSearchTerm(''); searchRef.current?.focus();
  };

  // Código escaneado o tecleado: etiqueta de báscula (producto + kilos) o código de producto.
  // Si el servidor no lo reconoce, se queda como búsqueda por nombre.
  const leerCodigo = async (codigo: string, siNo?: () => void) => {
    const c = codigo.trim();
    if (!c) return;
    try {
      const r = await pospdvApi.leerCodigo(c, { clienteId: clienteId ?? undefined });
      const { producto, cantidad } = r.data;
      if (cantidad != null && !(cantidad > 0)) return toast.error('La etiqueta no trae peso');
      addItem(producto, cantidad ?? undefined);
    } catch (err: any) {
      if (err?.response?.status === 404 && siNo) return siNo();
      if (err?.response?.status === 404) { setSearchTerm(c); return; }
      toast.error(err?.response?.data?.message || 'No se pudo leer el código');
    }
  };
  leerCodigoRef.current = (c) => leerCodigo(c);

  const imprimirTicket = async (ventaId: number) => {
    const { anchoMm } = leerEquipo();
    try {
      const r = await pospdvApi.getTicket(ventaId, 'html', anchoMm);
      await imprimir(typeof r.data === 'string' ? r.data : String(r.data));
    } catch (e: any) {
      toast.error('No se imprimió el ticket: ' + (e?.response?.data?.message || e?.message || 'error'));
    }
  };

  // Abrir el cajón sin venta: el servidor autoriza (PIN de supervisor) y lo anota.
  const cajonMutation = useMutation({
    mutationFn: (data: { pinSupervisor?: string }) => pospdvApi.abrirCajon({ ...data, sucursalId, motivo: 'Abrir cajón sin venta (POS)' }),
    onSuccess: async () => {
      try { await pulsoCajon(); toast.success('Cajón abierto'); } catch (e: any) { toast.error(e?.message || 'No abrió el cajón'); }
    },
    onError: (err: any, vars) => {
      if (!pin.solicitar(err, (p) => cajonMutation.mutate({ ...vars, pinSupervisor: p }))) toast.error(err.response?.data?.message || 'Error');
    },
  });
  const pedirCajon = () => {
    if (!esEscritorio()) return toast.error('El cajón sólo se abre desde la app de escritorio de la caja');
    cajonMutation.mutate({});
  };

  const removeItem = (productoId: number) => setItems(items.filter((i) => i.productoId !== productoId));
  const updateItem = (productoId: number, field: string, value: number) => {
    setItems(items.map((i) => i.productoId === productoId ? { ...i, [field]: value, ...(field === 'precioUnitario' ? { precioManual: true, origenPrecio: 'Precio a mano' } : {}) } : i));
  };
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter') return;
    const primero = () => { if (products?.data?.[0]) addItem(products.data[0]); };
    // Lo que parece código (sin espacios) se lee primero como código o etiqueta de báscula.
    if (/^\S{4,}$/.test(searchTerm.trim())) { e.preventDefault(); leerCodigo(searchTerm, primero); } else primero();
  };
  const addPayment = () => {
    const rm = PAYMENT_METHODS.filter((m) => !payments.find((p) => p.metodoPago === m));
    if (rm.length === 0) return toast.error('Todos los metodos usados');
    setPayments([...payments, { metodoPago: rm[0], monto: 0 }]);
  };
  const updatePayment = (i: number, f: string, v: any) => {
    setPayments(payments.map((p, idx) => idx === i ? { ...p, [f]: f === 'monto' ? (parseFloat(v) || 0) : v } : p));
  };
  const removePayment = (i: number) => { if (payments.length > 1) setPayments(payments.filter((_, idx) => idx !== i)); };

  const handleCheckout = () => {
    if (items.length === 0) return toast.error('Agregue productos');
    if (tipoVenta !== 'CREDITO' && remaining > 0.01) return toast.error('Falta $' + remaining.toFixed(2));
    if (tipoVenta === 'CREDITO' && !clienteId) return toast.error('Seleccione cliente');
    saleMutation.mutate({
      items: items.map((i) => ({ productoId: i.productoId, cantidad: i.cantidad, precioUnitario: i.precioUnitario, descuento: i.descuento })),
      // A crédito lo pagado es anticipo; los renglones en $0 no se mandan.
      pagos: payments.filter((p) => p.monto > 0).map((p) => ({ metodoPago: p.metodoPago, monto: p.monto })),
      tipoVenta, clienteId: clienteId ?? undefined, sucursalId,
    });
  };
  handleCheckoutRef.current = handleCheckout;

  const handleHold = () => {
    if (items.length === 0) return toast.error('Agregue productos');
    holdMutation.mutate({
      items: items.map((i) => ({ productoId: i.productoId, cantidad: i.cantidad, precioUnitario: i.precioUnitario, descuento: i.descuento, iva: i.iva })),
      pagos: payments.map((p) => ({ metodoPago: p.metodoPago, monto: p.monto })),
      tipoVenta, clienteId, sucursalId: user?.sucursalId || 1,
    });
  };
  handleHoldRef.current = handleHold;

  const generateTicketHtml = (ticket: any) => {
    const itemsHtml = ticket.detalles?.map((d: any) => `<tr><td>${d.cantidad}x ${d.producto?.descripcionCorta}</td><td class="text-right">$${Number(d.subtotal || 0).toFixed(2)}</td></tr>`).join('');
    return `<div style="text-align:center;margin-bottom:16px"><h1>ERP Abarrotes</h1><p style="color:#666">Ticket de Venta</p><p><strong>Folio:</strong> ${ticket.folio}</p><p><strong>Fecha:</strong> ${new Date(ticket.createdAt).toLocaleString()}</p><p><strong>Cliente:</strong> ${ticket.cliente?.razonSocial || 'Mostrador'}</p></div><table><thead><tr><th>Producto</th><th class="text-right">Importe</th></tr></thead><tbody>${itemsHtml}</tbody></table><div class="text-right mt-4"><p>Subtotal: <strong>$${Number(ticket.subtotal).toFixed(2)}</strong></p><p>IVA: <strong>$${Number(ticket.iva).toFixed(2)}</strong></p><p style="font-size:18px">Total: <strong>$${Number(ticket.total).toFixed(2)}</strong></p></div>`;
  };

  // ---- SHORTCUT HELP ---- //
  if (showShortcuts) {
    return (
      <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
        <div className="bg-white rounded-xl p-6 w-full max-w-md">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-lg font-bold">Atajos de Teclado - POS</h2>
            <button onClick={() => setShowShortcuts(false)}><X className="w-5 h-5" /></button>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm">
            {[['F1','Ayuda'],['F2','Buscar producto'],['F3','Cliente'],['F4','Cliente Rapido'],['F5','Limpiar carrito'],['F6','Pausar venta (Hold)'],['F7','Recuperar venta'],['F8','Cobrar (Checkout)'],['Shift+F8','Registrar merma'],['F9','Retiro efectivo'],['F10','Entrada efectivo'],['F11','Reporte X'],['F12','Devolucion'],['Enter','Agregar producto']].map(([k,v])=>(
              <div key={k as string} className="flex gap-2 items-center bg-gray-50 rounded p-2">
                <kbd className="px-2 py-1 bg-gray-700 text-white rounded text-xs font-mono min-w-[40px] text-center">{k}</kbd>
                <span>{v}</span>
              </div>
            ))}
          </div>
          <button onClick={() => setShowShortcuts(false)} className="btn-primary w-full mt-4">Cerrar</button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">POS - Punto de Venta</h1>
        <div className="flex gap-2">
          {view === 'list' && <ExportButton endpoint="sales" filename="ventas" />}
          <button onClick={() => setShowShortcuts(true)} className="btn-secondary text-xs flex items-center gap-1" title="F1"><HelpCircle className="w-4 h-4" /> Atajos</button>
          <button onClick={() => setView('pos')} className={`btn-${view === 'pos' ? 'primary' : 'secondary'} text-xs`}>POS</button>
          <button onClick={() => setView('list')} className={`btn-${view === 'list' ? 'primary' : 'secondary'} text-xs`}>Historial</button>
        </div>
      </div>

      {view === 'pos' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* LEFT: Product search + cart + fast buttons */}
          <div className="lg:col-span-2 space-y-4">
            {efectivo?.excede && (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900" role="alert">
                <span className="flex items-center gap-2"><AlertTriangle className="w-4 h-4" /> Hay ${Number(efectivo.efectivoEnCaja).toFixed(2)} en caja; el límite es ${Number(efectivo.limite).toFixed(2)}. Haz un retiro.</span>
                <button onClick={() => setShowRetiro(true)} className="btn-secondary text-xs">Retiro (F9)</button>
              </div>
            )}
            {efectivo && !efectivo.corteId && (
              <div className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-2 text-sm text-gray-600">No hay corte abierto en esta sucursal: los retiros y entradas necesitan uno (Cortes de Caja).</div>
            )}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input ref={searchRef} type="text" placeholder="F2: Buscar producto..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} onKeyDown={handleKeyDown} className="input-field pl-10" />
            </div>

            {searchTerm && products?.data && (
              <div className="absolute z-10 bg-white border rounded-lg shadow-lg max-h-60 overflow-y-auto w-[calc(100%-2rem)] max-w-lg">
                {products.data.map((p: any) => (
                  <button key={p.id} onClick={() => addItem(p)} className="w-full text-left px-4 py-2 hover:bg-gray-50 flex justify-between items-center border-b">
                    <div><span className="text-sm font-medium">{p.descripcionCorta}</span><span className="text-xs text-gray-400 ml-2 font-mono">{p.codigoBarras || p.codigoInterno}</span></div>
                    <span className="text-sm font-bold text-primary-600">${Number(p.precioMenudeo).toFixed(2)}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Fast product buttons */}
            {fastProducts && fastProducts.length > 0 && !searchTerm && (
              <div className="card space-y-2">
                <h3 className="text-xs font-semibold text-gray-500 uppercase">Productos Rapidos</h3>
                <div className="grid grid-cols-4 gap-2">
                  {fastProducts.map((p: any) => (
                    <button key={p.id} onClick={() => addItem(p)} className="bg-gray-50 hover:bg-primary-50 hover:border-primary-300 border rounded-lg p-2 text-center transition-colors">
                      <div className="text-xs font-medium truncate">{p.descripcionCorta}</div>
                      <div className="text-sm font-bold text-primary-600">${Number(p.precioMenudeo).toFixed(0)}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Quick action buttons */}
            <div className="flex flex-wrap gap-2">
              <button onClick={handleHold} className="btn-secondary text-xs flex items-center gap-1" title="F6"><Pause className="w-3 h-3" /> Hold</button>
              <button onClick={() => { setShowHeldSales(true); loadHeldSales(); }} className="btn-secondary text-xs flex items-center gap-1" title="F7"><Play className="w-3 h-3" /> Recall</button>
              <button onClick={() => setShowRetiro(true)} className="btn-secondary text-xs flex items-center gap-1 text-red-600" title="F9"><ArrowUpCircle className="w-3 h-3" /> Retiro</button>
              <button onClick={() => setShowEntrada(true)} className="btn-secondary text-xs flex items-center gap-1 text-green-600" title="F10"><ArrowDownCircle className="w-3 h-3" /> Entrada</button>
              <button onClick={() => notaMutation.mutate({ items, clienteId, sucursalId: user?.sucursalId || 1 })} className="btn-secondary text-xs flex items-center gap-1" title="Nota de Venta"><ClipboardList className="w-3 h-3" /> Nota</button>
              <button onClick={loadReporteX} className="btn-secondary text-xs flex items-center gap-1" title="F11"><BarChart3 className="w-3 h-3" /> Reporte X</button>
              <button onClick={pedirCajon} className="btn-secondary text-xs flex items-center gap-1" title="Abrir el cajón sin venta (PIN de supervisor)" disabled={cajonMutation.isPending}><Inbox className="w-3 h-3" /> Cajón</button>
            </div>

            {/* Cart */}
            <div className="card p-0 overflow-hidden">
              <table className="w-full">
                <thead className="bg-gray-50 border-b">
                  <tr>
                    <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Producto</th>
                    <th className="text-center px-2 py-3 text-sm font-medium text-gray-500 w-16">Cant</th>
                    <th className="text-right px-2 py-3 text-sm font-medium text-gray-500 w-24">Precio</th>
                    <th className="text-right px-2 py-3 text-sm font-medium text-gray-500 w-16">Desc</th>
                    <th className="text-right px-4 py-3 text-sm font-medium text-gray-500 w-24">Subtotal</th>
                    <th className="w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {items.length === 0 ? (
                    <tr><td colSpan={6} className="text-center py-12 text-gray-400"><ShoppingCart className="w-12 h-12 mx-auto mb-2 opacity-30" />Carrito vacio - F2 para buscar</td></tr>
                  ) : items.map((item) => (
                    <tr key={item.productoId}>
                      <td className="px-4 py-2 text-sm">{item.descripcion}</td>
                      <td className="px-2 py-2"><input type="number" min="0.001" step="1" value={item.cantidad} onChange={(e) => updateItem(item.productoId, 'cantidad', parseFloat(e.target.value) || 0)} className="input-field w-14 text-center text-sm" /></td>
                      <td className="px-2 py-2"><input type="number" step="0.01" value={item.precioUnitario} onChange={(e) => updateItem(item.productoId, 'precioUnitario', parseFloat(e.target.value) || 0)} className="input-field w-22 text-right text-sm" />{item.origenPrecio && <div className="text-[10px] text-primary-600 text-right truncate" title={item.origenPrecio}>{item.origenPrecio}</div>}</td>
                      <td className="px-2 py-2"><input type="number" step="0.01" value={item.descuento} onChange={(e) => updateItem(item.productoId, 'descuento', parseFloat(e.target.value) || 0)} className="input-field w-14 text-right text-sm" /></td>
                      <td className="px-4 py-2 text-sm text-right font-medium">${(item.cantidad * item.precioUnitario - item.descuento).toFixed(2)}</td>
                      <td className="px-2 py-2"><button onClick={() => removeItem(item.productoId)} className="text-red-500 hover:text-red-700"><Trash2 className="w-4 h-4" /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* RIGHT: Totals + Payments */}
          <div className="space-y-4">
            <div className="card space-y-3">
              <h3 className="font-semibold">Resumen</h3>
              <div className="flex justify-between text-sm"><span>Subtotal</span><span>${subtotal.toFixed(2)}</span></div>
              <div className="flex justify-between text-sm"><span>Descuento</span><span className="text-red-600">-${descuentoTotal.toFixed(2)}</span></div>
              <div className="flex justify-between text-sm"><span>IVA</span><span>${iva.toFixed(2)}</span></div>
              <div className="flex justify-between text-lg font-bold border-t pt-2"><span>Total</span><span className="text-primary-600">${total.toFixed(2)}</span></div>
            </div>

            <div className="card space-y-3">
              <div className="flex gap-2">
                <button onClick={() => setTipoVenta('CONTADO')} className={`flex-1 py-2 rounded-lg text-sm font-medium ${tipoVenta === 'CONTADO' ? 'bg-primary-600 text-white' : 'bg-gray-100'}`}>Contado</button>
                <button onClick={() => setTipoVenta('CREDITO')} className={`flex-1 py-2 rounded-lg text-sm font-medium ${tipoVenta === 'CREDITO' ? 'bg-yellow-500 text-white' : 'bg-gray-100'}`}>Credito</button>
              </div>
              <button onClick={() => setShowClientSelector(true)} className="w-full text-left input-field text-sm">
                {clienteNombre || (clienteId ? `Cliente #${clienteId}` : 'F3: Seleccionar cliente...')}
              </button>
            </div>

            <div className="card space-y-3">
              <div className="flex justify-between items-center"><h3 className="font-semibold text-sm">Pagos</h3><button onClick={addPayment} className="text-xs btn-secondary py-1 flex items-center gap-1"><Plus className="w-3 h-3" /> Agregar</button></div>
              {payments.map((p, i) => (
                <div key={i} className="flex gap-2 items-center">
                  <select value={p.metodoPago} onChange={(e) => updatePayment(i, 'metodoPago', e.target.value)} className="input-field text-sm w-32">{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}</select>
                  <input type="number" step="0.01" placeholder="Monto" value={p.monto || ''} onChange={(e) => updatePayment(i, 'monto', e.target.value)} className="input-field text-sm flex-1" />
                  {payments.length > 1 && <button onClick={() => removePayment(i)} className="text-red-500"><X className="w-4 h-4" /></button>}
                </div>
              ))}
              <div className="flex justify-between text-sm border-t pt-2"><span>Pagado</span><span className="font-medium">${paidTotal.toFixed(2)}</span></div>
              {remaining > 0.01 && <div className="flex justify-between text-sm text-red-600 font-medium"><span>Faltante</span><span>${remaining.toFixed(2)}</span></div>}
              {cambio > 0 && <div className="flex justify-between text-sm text-green-600 font-bold"><span>Vuelto</span><span>${cambio.toFixed(2)}</span></div>}
            </div>

            <button onClick={handleCheckout} className="btn-primary w-full py-3 text-lg" disabled={items.length === 0 || saleMutation.isPending || (tipoVenta !== 'CREDITO' && remaining > 0.01)}>
              {saleMutation.isPending ? 'Procesando...' : `F8: Cobrar $${total.toFixed(2)}`}
            </button>
          </div>
        </div>
      ) : (
        <div className="card p-0 overflow-hidden">
          <table className="w-full">
            <thead className="bg-gray-50 border-b"><tr><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Folio</th><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Cliente</th><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Vendedor</th><th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Tipo</th><th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Total</th><th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Estatus</th><th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Fecha</th><th className="text-center px-4 py-3 text-sm font-medium text-gray-500 w-16">Accion</th></tr></thead>
            <tbody className="divide-y">
              {salesHistory?.data?.length === 0 && <tr><td colSpan={8} className="text-center py-12 text-gray-400">No hay ventas registradas</td></tr>}
              {salesHistory?.data?.map((v: any) => (
                <tr key={v.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm font-mono">{v.folio}</td><td className="px-4 py-3 text-sm">{v.cliente?.razonSocial || 'Mostrador'}</td><td className="px-4 py-3 text-sm text-gray-500">{v.vendedor?.nombre} {v.vendedor?.apellidos}</td>
                  <td className="px-4 py-3 text-center"><span className={v.tipoVenta === 'CREDITO' ? 'badge-warning' : 'badge-success'}>{v.tipoVenta}</span></td>
                  <td className="px-4 py-3 text-sm text-right font-medium">${Number(v.total).toFixed(2)}</td>
                  <td className="px-4 py-3 text-center"><span className={v.estatus === 'COMPLETADA' ? 'badge-success' : v.estatus === 'CANCELADA' ? 'badge-danger' : 'badge-warning'}>{v.estatus}</span></td>
                  <td className="px-4 py-3 text-sm text-right text-gray-500">{new Date(v.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-3 text-center">
                    {v.estatus === 'COMPLETADA' && <button onClick={() => setCancelando(v)} className="text-red-500" title="Cancelar" aria-label={`Cancelar venta ${v.folio}`}><XCircle className="w-4 h-4" /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ---- MODALS ---- */}
      {showClientSelector && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowClientSelector(false)}>
          <div className="bg-white rounded-xl p-6 w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4"><h3 className="font-semibold">Seleccionar Cliente</h3><button onClick={() => setShowClientSelector(false)}><X className="w-5 h-5" /></button></div>
            <input type="text" placeholder="Buscar cliente..." value={clienteSearch} onChange={(e) => setClienteSearch(e.target.value)} className="input-field mb-3" autoFocus />
            <div className="max-h-60 overflow-y-auto">
              <button onClick={() => { setClienteId(null); setClienteNombre('Mostrador'); setShowClientSelector(false); }} className="w-full text-left px-3 py-2 hover:bg-gray-50 rounded text-sm font-medium mb-1">Mostrador (sin cliente)</button>
              {clients?.map((c: any) => (
                <button key={c.id} onClick={() => { setClienteId(c.id); setClienteNombre(c.razonSocial || c.nombreComercial); setShowClientSelector(false); }} className="w-full text-left px-3 py-2 hover:bg-gray-50 rounded text-sm flex justify-between"><span>{c.razonSocial || c.nombreComercial}</span><span className="text-gray-400">{c.rfc}</span></button>
              ))}
            </div>
          </div>
        </div>
      )}

      {showQuickClient && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowQuickClient(false)}>
          <div className="bg-white rounded-xl p-6 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-3">Cliente Rapido</h3>
            <input placeholder="Nombre" value={quickClient.nombre} onChange={(e) => setQuickClient({ ...quickClient, nombre: e.target.value })} className="input-field mb-2" />
            <input placeholder="Telefono" value={quickClient.telefono} onChange={(e) => setQuickClient({ ...quickClient, telefono: e.target.value })} className="input-field mb-3" />
            <button onClick={() => quickClientMutation.mutate(quickClient)} disabled={!quickClient.nombre} className="btn-primary w-full">Crear y Seleccionar</button>
          </div>
        </div>
      )}

      {showRetiro && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowRetiro(false)}>
          <div className="bg-white rounded-xl p-6 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-1">Retiro de Efectivo</h3>
            {efectivo?.corteId ? (
              <>
                <p className="text-xs text-gray-500 mb-3">Corte #{efectivo.corteId} · en caja ${Number(efectivo.efectivoEnCaja).toFixed(2)} · pide PIN de supervisor</p>
                <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); retiroMutation.mutate({ corteId: efectivo.corteId, monto: Number(f.get('monto')), motivoId: f.get('motivoId') ? Number(f.get('motivoId')) : undefined, motivo: (f.get('motivo') as string) || undefined }); }}>
                  <input name="monto" type="number" step="0.01" min="0.01" max={efectivo.efectivoEnCaja} placeholder="Monto $" className="input-field mb-2" required autoFocus />
                  <select name="motivoId" className="input-field mb-2" required defaultValue="">
                    <option value="" disabled>Motivo…</option>
                    {motivosRetiro?.map((m: any) => <option key={m.id} value={m.id}>{m.descripcion}</option>)}
                  </select>
                  <input name="motivo" placeholder="Nota (opcional)" className="input-field mb-3" />
                  <button type="submit" className="btn-primary w-full bg-red-600" disabled={retiroMutation.isPending}>Registrar Retiro</button>
                </form>
              </>
            ) : (
              <p className="text-sm text-gray-600">No hay corte abierto. Ábrelo en Cortes de Caja.</p>
            )}
          </div>
        </div>
      )}

      {showEntrada && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowEntrada(false)}>
          <div className="bg-white rounded-xl p-6 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-3">Entrada de Efectivo</h3>
            <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); if (!efectivo?.corteId) return toast.error('No hay corte abierto'); entradaMutation.mutate({ corteId: efectivo.corteId, monto: Number(f.get('monto')), motivo: f.get('motivo') as string }); }}>
              <input name="monto" type="number" step="0.01" placeholder="Monto $" className="input-field mb-2" required />
              <input name="motivo" placeholder="Motivo" className="input-field mb-3" />
              <button type="submit" className="btn-primary w-full bg-green-600">Registrar Entrada</button>
            </form>
          </div>
        </div>
      )}

      {showHeldSales && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowHeldSales(false)}>
          <div className="bg-white rounded-xl p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between mb-3"><h3 className="font-semibold">Ventas Pausadas</h3><button onClick={() => setShowHeldSales(false)}><X className="w-5 h-5" /></button></div>
            {heldSales.length === 0 && <p className="text-gray-400 text-sm">No hay ventas pausadas</p>}
            {heldSales.map((h: any) => {
              const d = h.data;
              const renglones = d.items || [];
              const total = renglones.reduce((s: number, i: any) => s + i.cantidad * i.precioUnitario - (i.descuento || 0), 0) + ivaDeRenglones(renglones);
              return (
                <button key={h.id} onClick={() => recallHeld(d)} className="w-full text-left px-3 py-2 hover:bg-gray-50 rounded flex justify-between items-center border-b">
                  <div><span className="text-sm font-medium">{h.id}</span><span className="text-xs text-gray-400 ml-2">{d.items?.length || 0} items</span></div>
                  <span className="text-sm font-bold">${total.toFixed(2)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {cancelando && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setCancelando(null)}>
          <div className="bg-white rounded-xl p-6 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-1">Cancelar venta {cancelando.folio}</h3>
            <p className="text-xs text-gray-500 mb-3">${Number(cancelando.total).toFixed(2)} · regresa la mercancía al inventario · pide PIN de supervisor</p>
            <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); cancelMutation.mutate({ id: cancelando.id, motivoId: f.get('motivoId') ? Number(f.get('motivoId')) : undefined, motivoCancelacion: (f.get('nota') as string) || undefined }); }}>
              <select name="motivoId" className="input-field mb-2" required defaultValue="">
                <option value="" disabled>Motivo…</option>
                {motivosCancelacion?.map((m: any) => <option key={m.id} value={m.id}>{m.descripcion}</option>)}
              </select>
              <input name="nota" placeholder="Nota (opcional)" className="input-field mb-3" />
              <div className="flex gap-2">
                <button type="button" onClick={() => setCancelando(null)} className="btn-secondary flex-1">Volver</button>
                <button type="submit" className="btn-primary flex-1 bg-red-600" disabled={cancelMutation.isPending}>Cancelar venta</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {pin.modal}

      {pesando && <ModalPeso producto={pesando} onCancelar={() => { setPesando(null); searchRef.current?.focus(); }} onPeso={(kg) => { const p = pesando; setPesando(null); addItem(p, kg); }} />}

      {lastTicket && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setLastTicket(null)}>
          <div className="bg-white rounded-xl p-6 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <div className="text-center mb-4"><Printer className="w-8 h-8 mx-auto mb-2 text-primary-600" /><h3 className="font-bold text-lg">ERP Abarrotes</h3><p className="text-xs text-gray-500">Ticket de Venta</p></div>
            <div className="text-xs text-gray-500 mb-3 border-b pb-2"><p>Folio: <span className="font-mono font-medium text-gray-800">{lastTicket.folio}</span></p><p>Fecha: {new Date(lastTicket.createdAt).toLocaleString()}</p><p>Cliente: {lastTicket.cliente?.razonSocial || 'Mostrador'}</p></div>
            <div className="space-y-1 text-sm mb-3">{lastTicket.detalles?.map((d: any, i: number) => (<div key={i} className="flex justify-between"><span className="flex-1">{d.cantidad}x {d.producto?.descripcionCorta}</span><span className="font-mono">${Number(d.subtotal || d.precioUnitario * d.cantidad).toFixed(2)}</span></div>))}</div>
            <div className="border-t pt-2 space-y-1 text-sm font-medium"><div className="flex justify-between"><span>Subtotal</span><span>${Number(lastTicket.subtotal).toFixed(2)}</span></div><div className="flex justify-between"><span>IVA</span><span>${Number(lastTicket.iva).toFixed(2)}</span></div><div className="flex justify-between text-lg font-bold"><span>Total</span><span>${Number(lastTicket.total).toFixed(2)}</span></div></div>
            <button onClick={() => imprimirTicket(lastTicket.id)} className="btn-secondary flex items-center gap-2 w-full mb-2"><Printer className="w-4 h-4" /> Imprimir ticket</button>
            <button onClick={() => exportToPdf(`Ticket ${lastTicket.folio}`, generateTicketHtml(lastTicket))} className="btn-secondary flex items-center gap-2 w-full mb-2 text-xs">PDF carta</button>
            <button onClick={() => setLastTicket(null)} className="btn-primary w-full mt-4">Cerrar Ticket</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Kilos de un producto por peso: la báscula en vivo o escritos a mano. */
function ModalPeso({ producto, onPeso, onCancelar }: { producto: any; onPeso: (kg: number) => void; onCancelar: () => void }) {
  const [lectura, setLectura] = useState<Lectura | null>(null);
  const [estado, setEstado] = useState<EstadoBascula>('apagada');
  const [manual, setManual] = useState('');
  useEffect(() => escucharBascula(setLectura, (s) => setEstado(s), 0.75), []);
  const precio = Number(producto.precioMenudeo) || 0;
  const conBascula = estado !== 'apagada';
  const kgManual = Number(manual.replace(',', '.'));
  const usar = (kg: number) => { if (kg > 0) onPeso(Math.round(kg * 1000) / 1000); };
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={onCancelar}>
      <div className="bg-white dark:bg-gray-900 rounded-xl p-6 w-full max-w-sm space-y-4" role="dialog" aria-modal="true" aria-labelledby="t-peso" onClick={(e) => e.stopPropagation()}>
        <div>
          <h3 id="t-peso" className="font-semibold flex items-center gap-2"><Scale className="w-4 h-4" /> {producto.descripcionCorta}</h3>
          <p className="text-xs text-gray-500 dark:text-gray-400">${precio.toFixed(2)} por kilo</p>
        </div>
        {conBascula && (
          <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 px-4 py-3 text-center">
            <div className="font-mono text-4xl tabular-nums" aria-live="polite">{lectura ? lectura.kilos.toFixed(3) : '0.000'} kg</div>
            <div className="text-xs text-gray-500 dark:text-gray-400">{estado === 'conectando' ? 'Conectando con la báscula…' : estado === 'desconectada' ? 'Báscula desconectada' : lectura?.estable ? 'Estable · $' + (lectura.kilos * precio).toFixed(2) : 'Esperando peso estable…'}</div>
            <button type="button" className="btn-primary w-full mt-3" autoFocus disabled={!lectura?.estable || !(lectura.kilos > 0)} onClick={() => lectura && usar(lectura.kilos)}>Usar este peso</button>
          </div>
        )}
        <form onSubmit={(e) => { e.preventDefault(); usar(kgManual); }} className="space-y-2">
          <label className="block text-sm">
            <span className="mb-1 block text-gray-600 dark:text-gray-300">{conBascula ? 'O escribe los kilos' : 'Kilos'}</span>
            <input className="input-field text-right font-mono" inputMode="decimal" autoFocus={!conBascula} value={manual} onChange={(e) => setManual(e.target.value)} placeholder="0.000" />
          </label>
          {kgManual > 0 && <p className="text-xs text-right text-gray-500 dark:text-gray-400">Importe ${(kgManual * precio).toFixed(2)}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={onCancelar} className="btn-secondary flex-1">Cancelar</button>
            <button type="submit" className="btn-primary flex-1" disabled={!(kgManual > 0)}>Agregar</button>
          </div>
        </form>
      </div>
    </div>
  );
}
