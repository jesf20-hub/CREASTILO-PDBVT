import { useQuery } from '@tanstack/react-query';
import { dashboardApi, inventoryApi, purchasesApi } from '@/services/api';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { DollarSign, ShoppingCart, Package, AlertTriangle, CreditCard, TrendingUp, TrendingDown, Archive, Clock, Receipt, ArrowUp, ArrowDown } from 'lucide-react';

export default function DashboardPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => dashboardApi.get().then((r) => r.data),
    refetchInterval: 60000,
  });

  const { data: lowStock } = useQuery({
    queryKey: ['inventory-low'],
    queryFn: () => inventoryApi.list({ filtro: 'bajo_stock', limit: 10 }).then((r) => r.data),
  });

  const { data: trends } = useQuery({
    queryKey: ['dashboard-trends'],
    queryFn: () => dashboardApi.trends().then((r: any) => r.data),
    refetchInterval: 300000,
  });

  if (isLoading) return <div className="flex justify-center py-20"><div className="animate-spin w-8 h-8 border-4 border-primary-600 border-t-transparent rounded-full" /></div>;

  const ventasHoy = data?.ventasDia?.total || 0;
  const ventasAyer = data?.ventasDia?.ayer || 0;
  const diffVentas = ventasAyer > 0 ? ((ventasHoy - ventasAyer) / ventasAyer * 100).toFixed(1) : '0';
  const stats = [
    { label: 'Ventas del Dia', value: `$${ventasHoy.toLocaleString()}`, icon: ShoppingCart, color: 'bg-blue-500', sub: ventasAyer > 0 ? { text: `${diffVentas}% vs ayer`, up: Number(diffVentas) >= 0 } : null },
    // Merma y utilidad real (Fase 5, ADR-015): la utilidad del mes ya descuenta lo que se mermó.
    { label: 'Merma de hoy', value: `$${(data?.mermasDia?.costo || 0).toLocaleString()}`, icon: TrendingDown, color: 'bg-red-400', nota: `${data?.mermasDia?.registros || 0} registros · $${(data?.mermasDia?.evitable || 0).toLocaleString()} evitable` },
    { label: 'Utilidad real del mes', value: `$${(data?.ventasMes?.utilidadReal ?? data?.ventasMes?.utilidad ?? 0).toLocaleString()}`, icon: DollarSign, color: 'bg-emerald-500', nota: `bruta $${(data?.ventasMes?.utilidad || 0).toLocaleString()} menos merma $${(data?.ventasMes?.merma || 0).toLocaleString()}` },
    { label: 'Inventario Valorizado', value: `$${(data?.inventarioValorizado?.valorCosto || 0).toLocaleString()}`, icon: Archive, color: 'bg-purple-500' },
    { label: 'Productos Agotados', value: data?.productosAgotados || 0, icon: AlertTriangle, color: 'bg-red-500' },
    { label: 'CxC Pendiente', value: `$${(data?.cxcTotal?.total || 0).toLocaleString()}`, icon: CreditCard, color: 'bg-yellow-500' },
    { label: 'CxP Pendiente', value: `$${(data?.cxpTotal?.total || 0).toLocaleString()}`, icon: Receipt, color: 'bg-orange-500' },
    { label: 'Lotes por Caducar', value: data?.lotesPorCaducar || 0, icon: Clock, color: 'bg-rose-500' },
  ];

  const topProducts = data?.topProductos?.slice(0, 8) || [];
  const recentSales = data?.ventasUltimas || [];

  const alertas = data?.alertas || [];

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Dashboard Ejecutivo</h1>
        <span className="text-sm text-gray-500">Actualizado cada minuto</span>
      </div>

      {alertas.length > 0 && (
        <div className="space-y-2">
          {alertas.map((a: any, i: number) => (
            <div key={i} className={`flex items-center gap-3 px-4 py-3 rounded-lg text-sm ${
              a.tipo === 'danger' ? 'bg-red-50 text-red-700 border border-red-200' :
              a.tipo === 'warning' ? 'bg-yellow-50 text-yellow-700 border border-yellow-200' :
              'bg-blue-50 text-blue-700 border border-blue-200'
            }`}>
              <AlertTriangle className="w-5 h-5 flex-shrink-0" />
              <span className="flex-1">{a.mensaje}</span>
              {a.link && <a href={a.link} className="font-medium underline">Ver</a>}
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat) => (
          <div key={stat.label} className="card flex items-center gap-4">
            <div className={`${stat.color} p-3 rounded-lg flex-shrink-0`}>
              <stat.icon className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-sm text-gray-500 truncate">{stat.label}</p>
              <p className="text-2xl font-bold">{stat.value}</p>
              {'nota' in stat && stat.nota && <p className="text-xs text-gray-500 truncate">{stat.nota}</p>}
              {stat.sub && (
                <p className={`text-xs flex items-center gap-1 ${stat.sub.up ? 'text-green-600' : 'text-red-600'}`}>
                  {stat.sub.up ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />}
                  {stat.sub.text}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 card">
          <h3 className="font-semibold mb-4">Top Productos Vendidos (Mes)</h3>
          {topProducts.length > 0 ? (
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={topProducts}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="descripcionCorta" tick={{ fontSize: 11 }} angle={-45} textAnchor="end" height={80} />
                <YAxis />
                <Tooltip />
                <Bar dataKey="cantidadVendida" fill="#2563eb" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-gray-400 text-center py-10">Sin datos de ventas este mes</p>
          )}
        </div>

        <div className="space-y-6">
          <div className="card">
            <h3 className="font-semibold mb-4">Resumen Financiero</h3>
            <div className="space-y-3">
              <div className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                <span className="text-gray-600">Ventas del Mes</span>
                <span className="font-semibold text-green-600">${(data?.ventasMes?.total || 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                <span className="text-gray-600">Utilidad bruta</span>
                <span className="font-semibold text-emerald-600">${(data?.ventasMes?.utilidad || 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                <span className="text-gray-600">Merma del mes</span>
                <span className="font-semibold text-red-600">-${(data?.mermasMes?.costo || 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                <span className="text-gray-600">Utilidad real</span>
                <span className="font-semibold text-emerald-700">${(data?.ventasMes?.utilidadReal ?? data?.ventasMes?.utilidad ?? 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                <span className="text-gray-600">Cuentas por Cobrar</span>
                <span className="font-semibold text-yellow-600">${(data?.cxcTotal?.total || 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                <span className="text-gray-600">Cuentas por Pagar</span>
                <span className="font-semibold text-red-600">${(data?.cxpTotal?.total || 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                <span className="text-gray-600">Inventario (a costo)</span>
                <span className="font-semibold text-blue-600">${(data?.inventarioValorizado?.valorCosto || 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                <span className="text-gray-600">Inventario (a venta)</span>
                <span className="font-semibold text-purple-600">${(data?.inventarioValorizado?.valorVenta || 0).toLocaleString()}</span>
              </div>
            </div>
          </div>

          {lowStock?.data?.length > 0 && (
            <div className="card">
              <h3 className="font-semibold mb-3 flex items-center gap-2 text-yellow-700"><AlertTriangle className="w-5 h-5" /> Productos con Bajo Stock</h3>
              <div className="space-y-2">
                {lowStock.data.slice(0, 5).map((item: any) => (
                  <div key={item.id} className="flex justify-between text-sm">
                    <span className="truncate">{item.producto?.descripcionCorta}</span>
                    <span className="font-mono text-red-600 font-medium">{Number(item.existenciaActual).toFixed(0)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {recentSales?.length > 0 && (
            <div className="card">
              <h3 className="font-semibold mb-2">Ultimas Ventas</h3>
              <div className="space-y-2 text-sm">
                {recentSales.slice(0, 5).map((v: any) => (
                  <div key={v.id} className="flex justify-between">
                    <span className="text-gray-500 font-mono text-xs">{v.folio}</span>
                    <span className="font-medium">${Number(v.total).toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {trends?.data && trends.data.length > 0 && (
        <div className="card">
          <h3 className="font-semibold mb-4">Tendencia de Ventas - Ultimos {trends.data.length} meses</h3>
          <ResponsiveContainer width="100%" height={250}>
            <LineChart data={trends.data}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="periodo" tick={{ fontSize: 11 }} />
              <YAxis />
              <Tooltip formatter={(v: any) => ['$' + Number(v).toLocaleString(), 'Total']} />
              <Line type="monotone" dataKey="total" stroke="#2563eb" strokeWidth={2} dot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
          <div className="flex justify-center mt-3 gap-4 text-sm text-gray-500">
            <span>Promedio: <strong>${Number(trends.promedio || 0).toLocaleString()}</strong></span>
            <span className={Number(trends.tendencia) >= 0 ? 'text-green-600' : 'text-red-600'}>
              Tendencia: <strong>{Number(trends.tendencia).toFixed(1)}%</strong>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
