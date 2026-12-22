import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { reportsApi } from '@/services/api';
import { BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { Download } from 'lucide-react';
import toast from 'react-hot-toast';
import { aplicar, diaTienda, opcionesDe, type Campo, type Filtros, type TipoCampo } from '@/lib/condiciones';
import FiltroAvanzado from './FiltroAvanzado';

/**
 * Reportes con filtro avanzado y "Mis filtros" (Fase 4, ADR-014). Cada reporte convierte
 * lo que trae el servidor en filas planas con columnas tipadas; el filtro, la tabla, los
 * totales, la gráfica y el CSV usan las mismas filas filtradas.
 */

const COLORS = ['#2563eb', '#16a34a', '#dc2626', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#f97316', '#6366f1', '#14b8a6', '#e11d48', '#84cc16'];
const money = (n: unknown) => '$' + Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (n: unknown) => Number(n || 0).toLocaleString('es-MX', { maximumFractionDigits: 3 });
const hoyTienda = () => diaTienda(new Date().toISOString());

type Fila = Record<string, any>;
interface Columna { key: string; label: string; tipo: TipoCampo; dinero?: boolean; total?: boolean }
interface Reporte {
  nombre: string;
  usaFechas: boolean;
  cargar: (p: { fechaInicio: string; fechaFin: string }) => Promise<any>;
  filas: (data: any) => Fila[];
  columnas: Columna[];
  grafica?: 'barras' | 'pastel';
  /** Para la gráfica: etiqueta y valor. */
  eje?: { nombre: string; valor: string; etiquetaValor: string };
  /** Tarjetas arriba de la tabla con los totales del servidor (no cambian con el filtro). */
  resumen?: (data: any) => { label: string; valor: string; tono?: 'bien' | 'mal' }[];
}

const REPORTES: Record<string, Reporte> = {
  rentabilidad: {
    nombre: 'Utilidad real (después de merma)', usaFechas: true, grafica: 'barras',
    cargar: (p) => reportsApi.rentabilidad(p).then((r) => r.data),
    filas: (d) => (d?.porProducto ?? []).map((x: any) => ({
      codigo: x.codigo, producto: x.producto, vendido: Math.round((x.vendido - x.devuelto) * 100) / 100,
      utilidadBruta: x.utilidadBruta, cantidadMerma: x.cantidadMerma, merma: x.merma, utilidadReal: x.utilidadReal,
      margenBruto: x.margenBruto, margenReal: x.margenReal,
    })),
    columnas: [
      { key: 'codigo', label: 'Código', tipo: 'texto' }, { key: 'producto', label: 'Producto', tipo: 'texto' },
      { key: 'vendido', label: 'Vendido neto', tipo: 'numero', dinero: true, total: true },
      { key: 'utilidadBruta', label: 'Utilidad bruta', tipo: 'numero', dinero: true, total: true },
      { key: 'cantidadMerma', label: 'Cant. merma', tipo: 'numero', total: true },
      { key: 'merma', label: 'Merma', tipo: 'numero', dinero: true, total: true },
      { key: 'utilidadReal', label: 'Utilidad real', tipo: 'numero', dinero: true, total: true },
      { key: 'margenBruto', label: 'Margen bruto %', tipo: 'numero' }, { key: 'margenReal', label: 'Margen real %', tipo: 'numero' },
    ],
    eje: { nombre: 'producto', valor: 'merma', etiquetaValor: 'Merma' },
    resumen: (d) => {
      const r = d?.resumen;
      if (!r) return [];
      return [
        { label: 'Vendido neto (sin IVA)', valor: money(r.ingresos) },
        { label: `Utilidad bruta · ${r.margenBruto}%`, valor: money(r.utilidadBruta) },
        { label: `Merma · ${r.mermaSobreUtilidad}% de la utilidad`, valor: money(r.merma), tono: 'mal' },
        { label: `Utilidad real · ${r.margenReal}%`, valor: money(r.utilidadReal), tono: r.utilidadReal >= 0 ? 'bien' : 'mal' },
      ];
    },
  },
  'ajustes-mermas': {
    nombre: 'Ajustes y mermas', usaFechas: true, grafica: 'pastel',
    cargar: (p) => reportsApi.ajustesMermas(p).then((r) => r.data),
    filas: (d) => (d?.filas ?? []).map((x: any) => ({
      fecha: x.fecha, tipo: x.tipo === 'MERMA' ? 'Merma' : x.tipo === 'AJUSTE_POSITIVO' ? 'Sobrante (ajuste +)' : 'Faltante (ajuste −)',
      folio: x.folio, producto: x.producto, almacen: x.almacen, cantidad: x.cantidad, costo: x.costo,
      motivo: x.motivo, evitable: x.evitable === null ? '' : x.evitable ? 'Sí' : 'No', usuario: x.usuario,
      perdida: x.costo < 0 ? -x.costo : 0,
    })),
    columnas: [
      { key: 'fecha', label: 'Fecha', tipo: 'fecha' }, { key: 'tipo', label: 'Tipo', tipo: 'lista' },
      { key: 'folio', label: 'Folio', tipo: 'texto' }, { key: 'producto', label: 'Producto', tipo: 'texto' },
      { key: 'almacen', label: 'Almacén', tipo: 'lista' }, { key: 'cantidad', label: 'Cantidad', tipo: 'numero' },
      { key: 'costo', label: 'Costo', tipo: 'numero', dinero: true, total: true }, { key: 'motivo', label: 'Motivo', tipo: 'texto' },
      { key: 'evitable', label: '¿Evitable?', tipo: 'lista' }, { key: 'usuario', label: 'Usuario', tipo: 'lista' },
    ],
    eje: { nombre: 'tipo', valor: 'perdida', etiquetaValor: 'Pérdida' },
    resumen: (d) => {
      const t = d?.totales;
      if (!t) return [];
      return [
        { label: 'Sobrantes en conteo', valor: money(t.sobrantes), tono: 'bien' },
        { label: 'Faltantes en conteo', valor: money(t.faltantes), tono: 'mal' },
        { label: 'Mermas', valor: money(t.mermas), tono: 'mal' },
        { label: 'Neto a costo', valor: money(t.neto), tono: t.neto >= 0 ? 'bien' : 'mal' },
      ];
    },
  },
  'top-products': {
    nombre: 'Productos más vendidos', usaFechas: true, grafica: 'barras',
    cargar: (p) => reportsApi.topProducts({ ...p, limit: 50 }).then((r) => r.data),
    filas: (d) => (d ?? []).map((x: any) => ({
      codigo: x.codigoInterno, producto: x.descripcionCorta, cantidad: Number(x.cantidadVendida ?? 0),
      total: Number(x.totalVentas ?? 0), utilidad: Number(x.utilidad ?? 0),
    })),
    columnas: [
      { key: 'codigo', label: 'Código', tipo: 'texto' }, { key: 'producto', label: 'Producto', tipo: 'texto' },
      { key: 'cantidad', label: 'Cantidad', tipo: 'numero', total: true }, { key: 'total', label: 'Vendido', tipo: 'numero', dinero: true, total: true },
      { key: 'utilidad', label: 'Utilidad', tipo: 'numero', dinero: true, total: true },
    ],
    eje: { nombre: 'producto', valor: 'cantidad', etiquetaValor: 'Cantidad' },
  },
  sales: {
    nombre: 'Ventas', usaFechas: true,
    cargar: (p) => reportsApi.sales(p).then((r) => r.data),
    filas: (d) => (d?.ventas ?? []).map((v: any) => ({
      folio: v.folio, cliente: v.cliente?.razonSocial || 'Mostrador',
      vendedor: [v.vendedor?.nombre, v.vendedor?.apellidos].filter(Boolean).join(' '),
      tipoVenta: v.tipoVenta, metodoPago: v.metodoPago, total: Number(v.total),
      utilidad: (v.detalles ?? []).reduce((s: number, x: any) => s + Number(x.utilidad || 0), 0), fecha: v.createdAt,
    })),
    columnas: [
      { key: 'folio', label: 'Folio', tipo: 'texto' }, { key: 'cliente', label: 'Cliente', tipo: 'texto' },
      { key: 'vendedor', label: 'Vendedor', tipo: 'lista' }, { key: 'tipoVenta', label: 'Tipo', tipo: 'lista' },
      { key: 'metodoPago', label: 'Pago', tipo: 'lista' },
      { key: 'total', label: 'Total', tipo: 'numero', dinero: true, total: true },
      { key: 'utilidad', label: 'Utilidad', tipo: 'numero', dinero: true, total: true }, { key: 'fecha', label: 'Fecha', tipo: 'fecha' },
    ],
  },
  'sales-by-category': {
    nombre: 'Ventas por categoría', usaFechas: true, grafica: 'pastel',
    cargar: (p) => reportsApi.salesByCategory(p).then((r) => r.data),
    filas: (d) => (d ?? []).map((x: any) => ({ categoria: x.categoria, cantidad: x.cantidad, total: x.total, utilidad: x.utilidad })),
    columnas: [
      { key: 'categoria', label: 'Categoría', tipo: 'lista' }, { key: 'cantidad', label: 'Cantidad', tipo: 'numero', total: true },
      { key: 'total', label: 'Vendido', tipo: 'numero', dinero: true, total: true }, { key: 'utilidad', label: 'Utilidad', tipo: 'numero', dinero: true, total: true },
    ],
    eje: { nombre: 'categoria', valor: 'total', etiquetaValor: 'Vendido' },
  },
  'client-profitability': {
    nombre: 'Rentabilidad por cliente', usaFechas: false,
    cargar: () => reportsApi.clientProfitability().then((r) => r.data),
    filas: (d) => (d ?? []).map((x: any) => ({
      cliente: x.cliente, ventas: x.ventas, total: x.total, utilidad: x.utilidad,
      margen: x.total > 0 ? Math.round((x.utilidad / x.total) * 1000) / 10 : 0,
    })),
    columnas: [
      { key: 'cliente', label: 'Cliente', tipo: 'texto' }, { key: 'ventas', label: 'Ventas', tipo: 'numero', total: true },
      { key: 'total', label: 'Vendido', tipo: 'numero', dinero: true, total: true }, { key: 'utilidad', label: 'Utilidad', tipo: 'numero', dinero: true, total: true },
      { key: 'margen', label: 'Margen %', tipo: 'numero' },
    ],
  },
  inventory: {
    nombre: 'Inventario valorizado', usaFechas: false, grafica: 'pastel',
    cargar: () => reportsApi.inventory({}).then((r) => r.data),
    filas: (d) => (Array.isArray(d) ? d : d?.data ?? []).map((i: any) => {
      const costo = Number(i.costoPromedio || i.ultimoCosto || i.producto?.precioCompra || 0);
      return {
        producto: i.producto?.descripcionCorta, categoria: i.producto?.categoria?.nombre || 'Sin categoría',
        marca: i.producto?.marca?.nombre || '', almacen: i.almacen?.nombre, existencia: Number(i.existenciaActual),
        minimo: Number(i.existenciaMinima ?? 0), costo, valor: Math.round(Number(i.existenciaActual) * costo * 100) / 100,
      };
    }),
    columnas: [
      { key: 'producto', label: 'Producto', tipo: 'texto' }, { key: 'categoria', label: 'Categoría', tipo: 'lista' },
      { key: 'marca', label: 'Marca', tipo: 'lista' }, { key: 'almacen', label: 'Almacén', tipo: 'lista' },
      { key: 'existencia', label: 'Existencia', tipo: 'numero', total: true }, { key: 'minimo', label: 'Mínimo', tipo: 'numero' },
      { key: 'costo', label: 'Costo', tipo: 'numero', dinero: true }, { key: 'valor', label: 'Valor', tipo: 'numero', dinero: true, total: true },
    ],
    eje: { nombre: 'categoria', valor: 'valor', etiquetaValor: 'Valor' },
  },
  'inventory-rotation': {
    nombre: 'Rotación de inventario', usaFechas: false,
    cargar: () => reportsApi.inventoryRotation().then((r) => r.data),
    filas: (d) => (d ?? []).map((x: any) => ({ ...x, categoria: x.categoria || 'Sin categoría' })),
    columnas: [
      { key: 'producto', label: 'Producto', tipo: 'texto' }, { key: 'categoria', label: 'Categoría', tipo: 'lista' },
      { key: 'existencia', label: 'Existencia', tipo: 'numero', total: true }, { key: 'vendido90dias', label: 'Vendido 90 días', tipo: 'numero', total: true },
      { key: 'promedioDiario', label: 'Promedio diario', tipo: 'numero' }, { key: 'diasInventario', label: 'Días de inventario', tipo: 'numero' },
    ],
  },
  purchases: {
    nombre: 'Compras', usaFechas: true,
    cargar: (p) => reportsApi.purchases(p).then((r) => r.data),
    filas: (d) => (d?.ordenes ?? d?.data ?? []).map((o: any) => ({
      folio: o.folio, proveedor: o.proveedor?.razonSocial, estatus: String(o.estatus ?? '').replace(/_/g, ' '),
      total: Number(o.total), fecha: o.createdAt,
    })),
    columnas: [
      { key: 'folio', label: 'Folio', tipo: 'texto' }, { key: 'proveedor', label: 'Proveedor', tipo: 'texto' },
      { key: 'estatus', label: 'Estatus', tipo: 'lista' }, { key: 'total', label: 'Total', tipo: 'numero', dinero: true, total: true },
      { key: 'fecha', label: 'Fecha', tipo: 'fecha' },
    ],
  },
};

function celda(v: any, c: Columna) {
  if (c.tipo === 'numero') return c.dinero ? money(v) : num(v);
  if (c.tipo === 'fecha') return v ? new Date(v).toLocaleDateString('es-MX', { timeZone: 'America/Chihuahua' }) : '';
  return v ?? '';
}

function exportCSV(filas: Fila[], columnas: Columna[], filename: string) {
  if (!filas.length) return toast.error('No hay datos para exportar');
  const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [
    columnas.map((c) => esc(c.label)).join(','),
    ...filas.map((f) => columnas.map((c) => esc(c.tipo === 'fecha' ? diaTienda(f[c.key]) : f[c.key])).join(',')),
  ].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  a.click(); URL.revokeObjectURL(url);
  toast.success('Archivo exportado');
}

const SIN_FILTRO: Filtros = { condiciones: [], coincidir: 'todas' };

export default function ReportsPage() {
  const [reportType, setReportType] = useState('top-products');
  const [fechaInicio, setFechaInicio] = useState(() => hoyTienda().slice(0, 8) + '01');
  const [fechaFin, setFechaFin] = useState(hoyTienda);
  const [filtros, setFiltros] = useState<Filtros>(SIN_FILTRO);
  const rep = REPORTES[reportType];

  const { data, isLoading } = useQuery({
    queryKey: ['reports', reportType, rep.usaFechas ? fechaInicio : '', rep.usaFechas ? fechaFin : ''],
    queryFn: () => rep.cargar({ fechaInicio, fechaFin }),
  });

  const filas = useMemo(() => (data ? rep.filas(data) : []), [data, rep]);
  const campos = useMemo(() => {
    const out: Record<string, Campo> = {};
    for (const c of rep.columnas) {
      out[c.key] = { label: c.label, tipo: c.tipo, dinero: c.dinero, ...(c.tipo === 'lista' ? { opciones: opcionesDe(filas, c.key) } : {}) };
    }
    return out;
  }, [rep, filas]);
  const visibles = useMemo(() => aplicar(filas, filtros, campos), [filas, filtros, campos]);

  const cambiarReporte = (r: string) => { setReportType(r); setFiltros(SIN_FILTRO); };

  const grafica = rep.eje && visibles.length > 0 && (
    <div className="card">
      <h3 className="font-semibold mb-4">{rep.nombre}</h3>
      <ResponsiveContainer width="100%" height={rep.grafica === 'barras' ? 400 : 300}>
        {rep.grafica === 'barras' ? (
          <BarChart data={visibles.slice(0, 15)} layout="vertical" margin={{ left: 150 }}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis type="number" />
            <YAxis type="category" dataKey={rep.eje.nombre} tick={{ fontSize: 11 }} width={140} />
            <Tooltip />
            <Bar dataKey={rep.eje.valor} fill="#2563eb" radius={[0, 4, 4, 0]} name={rep.eje.etiquetaValor} />
          </BarChart>
        ) : (
          <PieChart>
            <Pie
              data={Object.entries(visibles.reduce((acc: Record<string, number>, f) => { acc[f[rep.eje!.nombre]] = (acc[f[rep.eje!.nombre]] || 0) + Number(f[rep.eje!.valor] || 0); return acc; }, {}))
                .map(([name, value]) => ({ name, value }))}
              dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={90}
              label={({ percent }) => `${(percent * 100).toFixed(0)}%`}>
              {visibles.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
            </Pie>
            <Tooltip formatter={(v: any) => (rep.columnas.find((c) => c.key === rep.eje!.valor)?.dinero ? money(v) : num(v))} />
            <Legend />
          </PieChart>
        )}
      </ResponsiveContainer>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Reportes</h1>
      </div>
      <div className="flex gap-4 flex-wrap items-center">
        <select aria-label="Reporte" value={reportType} onChange={(e) => cambiarReporte(e.target.value)} className="input-field w-60">
          {Object.entries(REPORTES).map(([k, r]) => <option key={k} value={k}>{r.nombre}</option>)}
        </select>
        {rep.usaFechas && (
          <>
            <input type="date" aria-label="Desde" value={fechaInicio} onChange={(e) => setFechaInicio(e.target.value)} className="input-field w-40" />
            <input type="date" aria-label="Hasta" value={fechaFin} onChange={(e) => setFechaFin(e.target.value)} className="input-field w-40" />
          </>
        )}
        <button onClick={() => exportCSV(visibles, rep.columnas, `${reportType}-${fechaFin}.csv`)} className="btn-secondary flex items-center gap-2">
          <Download className="w-4 h-4" /> Exportar CSV
        </button>
      </div>

      <FiltroAvanzado reporte={reportType} campos={campos} filtros={filtros} onCambiar={setFiltros} />

      {rep.resumen && data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {rep.resumen(data).map((t) => (
            <div key={t.label} className="card">
              <p className="text-sm text-gray-500">{t.label}</p>
              <p className={`text-2xl font-bold ${t.tono === 'mal' ? 'text-red-600' : t.tono === 'bien' ? 'text-green-600' : ''}`}>{t.valor}</p>
            </div>
          ))}
        </div>
      )}

      {grafica}

      <div className="card p-0 overflow-hidden">
        <div className="px-4 py-2 text-sm text-gray-500 border-b">
          {isLoading ? 'Cargando…' : visibles.length === filas.length ? `${filas.length} filas` : `${visibles.length} de ${filas.length} filas`}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 dark:bg-gray-700">
              <tr>
                {rep.columnas.map((c) => (
                  <th key={c.key} className={`px-4 py-3 text-sm font-medium text-gray-500 ${c.tipo === 'numero' ? 'text-right' : 'text-left'}`}>{c.label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {!isLoading && !visibles.length && (
                <tr><td colSpan={rep.columnas.length} className="text-center py-8 text-gray-400">{filas.length ? 'Ninguna fila cumple el filtro' : 'Sin datos'}</td></tr>
              )}
              {visibles.map((f, i) => (
                <tr key={i} className="hover:bg-gray-50 dark:hover:bg-gray-700/50 text-sm">
                  {rep.columnas.map((c) => (
                    <td key={c.key} className={`px-4 py-2 ${c.tipo === 'numero' ? 'text-right' : ''} ${c.key === 'folio' || c.key === 'codigo' ? 'font-mono' : ''}`}>{celda(f[c.key], c)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
            {visibles.length > 0 && rep.columnas.some((c) => c.total) && (
              <tfoot className="bg-gray-50 dark:bg-gray-700 font-bold text-sm">
                <tr>
                  {rep.columnas.map((c, i) => (
                    <td key={c.key} className={`px-4 py-3 ${c.tipo === 'numero' ? 'text-right' : ''}`}>
                      {c.total ? celda(visibles.reduce((s, f) => s + Number(f[c.key] || 0), 0), c) : i === 0 ? 'Totales' : ''}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
