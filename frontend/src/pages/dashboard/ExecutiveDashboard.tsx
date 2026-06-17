import { useQuery } from '@tanstack/react-query';
import api from '@/services/api';
import { DollarSign, CreditCard, Receipt, TrendingUp, Target, AlertTriangle, ArrowUp, ArrowDown } from 'lucide-react';

export default function ExecutiveDashboard() {
  const { data: exec, isLoading: execLoading } = useQuery({
    queryKey: ['dashboard-executive'],
    queryFn: () => api.get('/dashboard/executive').then((r) => r.data),
    refetchInterval: 120000,
  });

  const { data: trends, isLoading: trendsLoading } = useQuery({
    queryKey: ['dashboard-trends'],
    queryFn: () => api.get('/dashboard/trends').then((r) => r.data),
    refetchInterval: 300000,
  });

  const { data: alerts, isLoading: alertsLoading } = useQuery({
    queryKey: ['dashboard-alerts'],
    queryFn: () => api.get('/dashboard/alerts').then((r) => r.data),
    refetchInterval: 120000,
  });

  if (execLoading && trendsLoading) {
    return (
      <div className="flex justify-center py-20">
        <div className="animate-spin w-8 h-8 border-4 border-primary-600 border-t-transparent rounded-full" />
      </div>
    );
  }

  const kpis = [
    {
      label: 'Ventas Hoy',
      value: `$${(exec?.ventasHoy || 0).toLocaleString()}`,
      icon: DollarSign,
      color: 'bg-blue-500',
      sub: exec?.ventasAyer
        ? {
            text: `${(((exec.ventasHoy - exec.ventasAyer) / (exec.ventasAyer || 1)) * 100).toFixed(1)}% vs ayer`,
            up: exec.ventasHoy >= exec.ventasAyer,
          }
        : null,
    },
    {
      label: 'Ventas del Mes',
      value: `$${(exec?.ventasMes || 0).toLocaleString()}`,
      icon: TrendingUp,
      color: 'bg-green-500',
    },
    {
      label: 'Ventas del Ano',
      value: `$${(exec?.ventasAno || 0).toLocaleString()}`,
      icon: TrendingUp,
      color: 'bg-emerald-500',
    },
    {
      label: 'Cuentas por Cobrar',
      value: `$${(exec?.cxcTotal || 0).toLocaleString()}`,
      icon: CreditCard,
      color: 'bg-yellow-500',
    },
    {
      label: 'Cuentas por Pagar',
      value: `$${(exec?.cxpTotal || 0).toLocaleString()}`,
      icon: Receipt,
      color: 'bg-orange-500',
    },
    {
      label: 'Pipeline Activo',
      value: exec?.pipelineActivo ?? '-',
      icon: Target,
      color: 'bg-purple-500',
    },
  ];

  const trendData: { month: string; value: number }[] = trends?.data || trends?.ventas || [];
  const maxTrend = Math.max(...trendData.map((t: any) => t.value || 0), 1);

  const alertList: any[] = Array.isArray(alerts) ? alerts : alerts?.data || [];

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Dashboard Ejecutivo BI</h1>
        <span className="text-sm text-gray-500">Actualizado cada 2 min</span>
      </div>

      {alertList.length > 0 && (
        <div className="space-y-2">
          {alertList.map((a: any, i: number) => {
            const severidad = a.severidad || a.tipo || 'info';
            const isError = severidad === 'alta' || severidad === 'critica' || severidad === 'danger';
            const isWarn = severidad === 'media' || severidad === 'warning';
            return (
              <div
                key={i}
                className={`flex items-center gap-3 px-4 py-3 rounded-lg text-sm ${
                  isError
                    ? 'bg-red-50 text-red-700 border border-red-200'
                    : isWarn
                    ? 'bg-yellow-50 text-yellow-700 border border-yellow-200'
                    : 'bg-blue-50 text-blue-700 border border-blue-200'
                }`}
              >
                <AlertTriangle className="w-5 h-5 flex-shrink-0" />
                <div className="flex-1">
                  <span className="font-medium capitalize">{severidad}</span>: {a.mensaje || a.message}
                </div>
                {a.link && <a href={a.link} className="font-medium underline text-sm">Ver</a>}
              </div>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="card flex items-center gap-4">
            <div className={`${kpi.color} p-3 rounded-lg flex-shrink-0`}>
              <kpi.icon className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-sm text-gray-500 truncate">{kpi.label}</p>
              <p className="text-2xl font-bold">{kpi.value}</p>
              {kpi.sub && (
                <p className={`text-xs flex items-center gap-1 ${kpi.sub.up ? 'text-green-600' : 'text-red-600'}`}>
                  {kpi.sub.up ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />}
                  {kpi.sub.text}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="card">
        <h3 className="font-semibold mb-4">Tendencia de Ventas (12 Meses)</h3>
        {trendsLoading ? (
          <p className="text-gray-400 text-center py-8">Cargando tendencia...</p>
        ) : trendData.length > 0 ? (
          <div className="flex items-end gap-2 h-64 px-2">
            {trendData.map((t: any, i: number) => {
              const height = (t.value / maxTrend) * 100;
              return (
                <div key={i} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                  <span className="text-xs text-gray-500 font-medium">
                    ${t.value >= 1000 ? `${(t.value / 1000).toFixed(0)}k` : t.value}
                  </span>
                  <div
                    className="w-full bg-primary-500 hover:bg-primary-600 rounded-t transition-colors min-h-[4px]"
                    style={{ height: `${Math.max(height, 2)}%` }}
                    title={`${t.month || t.label || `Mes ${i + 1}`}: $${Number(t.value).toLocaleString()}`}
                  />
                  <span className="text-xs text-gray-400 truncate w-full text-center">
                    {t.month || t.label || `M${i + 1}`}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-gray-400 text-center py-8">Sin datos de tendencia</p>
        )}
      </div>
    </div>
  );
}
