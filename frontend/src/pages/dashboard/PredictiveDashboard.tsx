import { useQuery } from '@tanstack/react-query';
import { dashboardApi } from '@/services/api';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { TrendingUp, TrendingDown, AlertTriangle, Package, Clock } from 'lucide-react';

export default function PredictiveDashboard() {
  const { data: salesData, isLoading: salesLoading } = useQuery({
    queryKey: ['predictive-sales'],
    queryFn: () => dashboardApi.predictiveSales().then((r: any) => r.data),
    refetchInterval: 300000,
  });

  const { data: stockData, isLoading: stockLoading } = useQuery({
    queryKey: ['predictive-stock'],
    queryFn: () => dashboardApi.predictiveStock().then((r: any) => r.data),
    refetchInterval: 300000,
  });

  const urgenciaColors: Record<string, string> = {
    CRITICA: 'bg-red-500',
    ALTA: 'bg-orange-500',
    MEDIA: 'bg-yellow-500',
    BAJA: 'bg-green-500',
  };

  return (
    <div className="space-y-6">
      <h1 className="page-title">Tendencias y Proyecciones</h1>
      <p className="text-sm text-gray-500 -mt-4">
        Proyección estadística (regresión sobre ventas históricas) — no es un modelo de IA entrenado.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card">
          <h3 className="font-semibold mb-4 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-primary-600" />
            Prediccion de Ventas
          </h3>
          {salesLoading ? (
            <div className="flex justify-center py-10"><div className="animate-spin w-8 h-8 border-4 border-primary-600 border-t-transparent rounded-full" /></div>
          ) : salesData ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 bg-blue-50 rounded-lg text-center">
                  <p className="text-sm text-blue-600">Proximo Mes Estimado</p>
                  <p className="text-2xl font-bold text-blue-700">${(salesData.prediccionProximoMes || 0).toLocaleString()}</p>
                </div>
                <div className="p-4 bg-green-50 rounded-lg text-center">
                  <p className="text-sm text-green-600">Tendencia</p>
                  <p className={`text-2xl font-bold flex items-center justify-center gap-1 ${Number(salesData.tendencia) >= 0 ? 'text-green-700' : 'text-red-700'}`}>
                    {Number(salesData.tendencia) >= 0 ? <TrendingUp className="w-5 h-5" /> : <TrendingDown className="w-5 h-5" />}
                    {salesData.tendencia}%
                  </p>
                </div>
                <div className="p-4 bg-purple-50 rounded-lg text-center">
                  <p className="text-sm text-purple-600">Promedio 3 Meses</p>
                  <p className="text-2xl font-bold text-purple-700">${(salesData.promedio3Meses || 0).toLocaleString()}</p>
                </div>
                <div className="p-4 bg-amber-50 rounded-lg text-center">
                  <p className="text-sm text-amber-600">Confianza</p>
                  <p className="text-2xl font-bold text-amber-700">{salesData.confianza}</p>
                </div>
              </div>
              {salesData.historico?.length > 0 && (
                <div className="mt-4">
                  <h4 className="text-sm font-medium text-gray-500 mb-2">Historico de Ventas Mensual</h4>
                  <ResponsiveContainer width="100%" height={220}>
                    <LineChart data={salesData.historico}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip formatter={(v: any) => ['$' + Number(v).toLocaleString(), 'Total']} />
                      <Line type="monotone" dataKey="total" stroke="#2563eb" strokeWidth={2} dot={{ r: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          ) : (
            <p className="text-gray-400 text-center py-10">Sin datos disponibles</p>
          )}
        </div>

        <div className="card">
          <h3 className="font-semibold mb-4 flex items-center gap-2">
            <Package className="w-5 h-5 text-primary-600" />
            Stock Predictivo - Productos que se Agotaran
          </h3>
          {stockLoading ? (
            <div className="flex justify-center py-10"><div className="animate-spin w-8 h-8 border-4 border-primary-600 border-t-transparent rounded-full" /></div>
          ) : stockData?.length > 0 ? (
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {stockData.map((item: any, i: number) => (
                <div key={i} className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg">
                  <div className={`w-2 h-2 rounded-full ${urgenciaColors[item.urgencia] || 'bg-gray-400'} flex-shrink-0`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{item.producto}</p>
                    <p className="text-xs text-gray-500">
                      Stock: {item.stock} | Venta diaria: {item.ventaPromedioDiaria}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-sm font-bold flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {item.diasHastaAgotar >= 999 ? '999+' : item.diasHastaAgotar}d
                    </p>
                    <span className={`text-xs px-2 py-0.5 rounded-full text-white ${urgenciaColors[item.urgencia] || 'bg-gray-400'}`}>
                      {item.urgencia}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-gray-400 text-center py-10">Sin datos de stock predictivo</p>
          )}
        </div>
      </div>
    </div>
  );
}
