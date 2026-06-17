import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { reportsApi } from '@/services/api';
import { BarChart, Bar, LineChart, Line, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { Download, BarChart3 } from 'lucide-react';
import toast from 'react-hot-toast';

const COLORS = ['#2563eb', '#16a34a', '#dc2626', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#f97316', '#6366f1', '#14b8a6', '#e11d48', '#84cc16'];

function exportCSV(data: any[], filename: string) {
  if (!data?.length) return toast.error('No hay datos para exportar');
  const headers = Object.keys(data[0]);
  const csv = [headers.join(','), ...data.map((row) => headers.map((h) => `"${row[h] ?? ''}"`).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  a.click(); URL.revokeObjectURL(url);
  toast.success('Archivo exportado');
}

export default function ReportsPage() {
  const [reportType, setReportType] = useState('top-products');
  const [fechaInicio, setFechaInicio] = useState(new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0]);
  const [fechaFin, setFechaFin] = useState(new Date().toISOString().split('T')[0]);

  const { data, isLoading } = useQuery({
    queryKey: ['reports', reportType, fechaInicio, fechaFin],
    queryFn: () => {
      if (reportType === 'top-products') return reportsApi.topProducts({ fechaInicio, fechaFin, limit: 15 }).then((r) => r.data);
      if (reportType === 'sales') return reportsApi.sales({ fechaInicio, fechaFin }).then((r) => r.data);
      if (reportType === 'inventory') return reportsApi.inventory({}).then((r) => r.data);
      if (reportType === 'purchases') return reportsApi.purchases({ fechaInicio, fechaFin }).then((r) => r.data);
      return [];
    },
  });

  const handleExport = () => {
    if (!data) return;
    if (reportType === 'top-products') exportCSV(data, 'top-productos.csv');
    else if (reportType === 'sales') exportCSV(data?.ventas || [], 'ventas.csv');
    else if (reportType === 'inventory') exportCSV(data?.data || [], 'inventario.csv');
    else if (reportType === 'purchases') exportCSV(data?.data || [], 'compras.csv');
  };

  const inventoryByCategory = (data?.data || []).reduce((acc: any, item: any) => {
    const cat = item.producto?.categoria?.nombre || 'Sin categoría';
    acc[cat] = (acc[cat] || 0) + Number(item.existenciaActual || 0);
    return acc;
  }, {});
  const pieData = Object.entries(inventoryByCategory).map(([name, value]) => ({ name, value }));

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Reportes</h1>
      </div>
      <div className="flex gap-4 flex-wrap">
        <select value={reportType} onChange={(e) => setReportType(e.target.value)} className="input-field w-48">
          <option value="top-products">Top Productos</option>
          <option value="sales">Ventas</option>
          <option value="inventory">Inventario</option>
          <option value="purchases">Compras</option>
        </select>
        <input type="date" value={fechaInicio} onChange={(e) => setFechaInicio(e.target.value)} className="input-field w-40" />
        <input type="date" value={fechaFin} onChange={(e) => setFechaFin(e.target.value)} className="input-field w-40" />
        <button onClick={handleExport} className="btn-secondary flex items-center gap-2"><Download className="w-4 h-4" /> Exportar CSV</button>
      </div>

      {reportType === 'top-products' && (
        <div className="card">
          <h3 className="font-semibold mb-4">Top Productos Vendidos</h3>
          {isLoading ? <div className="text-center py-8">Cargando...</div> : data?.length > 0 ? (
            <ResponsiveContainer width="100%" height={400}>
              <BarChart data={data} layout="vertical" margin={{ left: 150 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis type="number" />
                <YAxis type="category" dataKey="descripcionCorta" tick={{ fontSize: 11 }} width={140} />
                <Tooltip />
                <Bar dataKey="cantidadVendida" fill="#2563eb" radius={[0, 4, 4, 0]} name="Cantidad" />
              </BarChart>
            </ResponsiveContainer>
          ) : <p className="text-gray-400 text-center py-8">Sin datos</p>}
        </div>
      )}

      {reportType === 'sales' && data?.ventas && (
        <div className="card p-0 overflow-hidden">
          <table className="w-full">
            <thead className="bg-gray-50"><tr><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Folio</th><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Cliente</th><th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Total</th><th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Utilidad</th><th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Fecha</th></tr></thead>
            <tbody className="divide-y">
              {data.ventas.map((v: any) => (
                <tr key={v.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm font-mono">{v.folio}</td>
                  <td className="px-4 py-3 text-sm">{v.cliente?.razonSocial || 'Mostrador'}</td>
                  <td className="px-4 py-3 text-sm text-right font-medium">${Number(v.total).toFixed(2)}</td>
                  <td className="px-4 py-3 text-sm text-right">${Number(v.detalles?.reduce((s: number, d: any) => s + Number(d.utilidad || 0), 0)).toFixed(2)}</td>
                  <td className="px-4 py-3 text-sm text-right text-gray-500">{new Date(v.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-gray-50 font-bold"><tr><td colSpan={2} className="px-4 py-3 text-sm">Totales</td><td className="px-4 py-3 text-sm text-right">${(data.totalVentas || 0).toFixed(2)}</td><td className="px-4 py-3 text-sm text-right">${(data.totalUtilidad || 0).toFixed(2)}</td><td></td></tr></tfoot>
          </table>
        </div>
      )}

      {reportType === 'inventory' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 card p-0 overflow-hidden">
            <h3 className="font-semibold p-4 pb-0">Inventario Valorizado</h3>
            <table className="w-full">
              <thead className="bg-gray-50"><tr><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Producto</th><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Categoría</th><th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Existencia</th><th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Costo</th><th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Valor Total</th></tr></thead>
              <tbody className="divide-y">
                {data?.data?.map((item: any) => (
                  <tr key={item.id} className="hover:bg-gray-50 text-sm">
                    <td className="px-4 py-2">{item.producto?.descripcionCorta}</td>
                    <td className="px-4 py-2 text-gray-500">{item.producto?.categoria?.nombre || '-'}</td>
                    <td className="px-4 py-2 text-right">{Number(item.existenciaActual).toFixed(0)}</td>
                    <td className="px-4 py-2 text-right">${Number(item.producto?.precioCompra || 0).toFixed(2)}</td>
                    <td className="px-4 py-2 text-right font-medium">${(Number(item.existenciaActual) * Number(item.producto?.precioCompra || 0)).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card">
            <h3 className="font-semibold mb-4">Distribución por Categoría</h3>
            {pieData.length > 0 ? (
              <ResponsiveContainer width="100%" height={300}>
                <PieChart>
                  <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label={({ name, percent }) => `${(percent * 100).toFixed(0)}%`}>
                    {pieData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            ) : <p className="text-gray-400 text-center py-10">Sin datos</p>}
          </div>
        </div>
      )}

      {reportType === 'purchases' && (
        <div className="card p-0 overflow-hidden">
          <table className="w-full">
            <thead className="bg-gray-50"><tr><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Folio</th><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Proveedor</th><th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Estatus</th><th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Total</th><th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Fecha</th></tr></thead>
            <tbody className="divide-y">
              {data?.data?.map((o: any) => (
                <tr key={o.id} className="hover:bg-gray-50 text-sm">
                  <td className="px-4 py-3 font-mono">{o.folio}</td>
                  <td className="px-4 py-3">{o.proveedor?.razonSocial}</td>
                  <td className="px-4 py-3 text-center"><span className="badge-gray">{o.estatus?.replace(/_/g, ' ')}</span></td>
                  <td className="px-4 py-3 text-right font-medium">${Number(o.total).toFixed(2)}</td>
                  <td className="px-4 py-3 text-right text-gray-500">{new Date(o.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
