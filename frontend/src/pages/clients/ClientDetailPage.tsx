import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { clientsApi, salesApi } from '@/services/api';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16', '#f97316', '#6366f1'];

export default function ClientDetailPage() {
  const { id } = useParams();
  const [tab, setTab] = useState<'info' | 'history' | 'estado'>('info');
  const clientId = Number(id);

  const { data: client } = useQuery({
    queryKey: ['client', id],
    queryFn: () => clientsApi.get(clientId).then((r) => r.data),
    enabled: !!id,
  });

  if (!client) return <div className="text-center py-12 text-gray-400">Cargando...</div>;

  return (
    <div className="space-y-6">
      <h1 className="page-title">{client.razonSocial || client.nombreComercial || 'Cliente'}</h1>

      <div className="flex gap-2 mb-4">
        {(['info', 'history', 'estado'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`${tab === t ? 'btn-primary' : 'btn-secondary'} text-sm`}>
            {t === 'info' ? 'Informacion' : t === 'history' ? 'Historial Compras' : 'Estado Cuenta'}
          </button>
        ))}
      </div>

      {tab === 'info' && <ClientInfo client={client} />}
      {tab === 'history' && <ClientHistory clientId={clientId} />}
      {tab === 'estado' && <ClientEstadoCuenta clientId={clientId} />}
    </div>
  );
}

function ClientInfo({ client }: { client: any }) {
  return (
    <div className="card grid grid-cols-1 md:grid-cols-2 gap-4">
      <div><span className="text-gray-500 text-sm">RFC:</span> <span className="font-medium">{client.rfc || '-'}</span></div>
      <div><span className="text-gray-500 text-sm">Codigo:</span> <span className="font-medium">{client.codigo}</span></div>
      <div><span className="text-gray-500 text-sm">Telefono:</span> <span className="font-medium">{client.contactoTelefono || '-'}</span></div>
      <div><span className="text-gray-500 text-sm">Email:</span> <span className="font-medium">{client.contactoEmail || '-'}</span></div>
      <div><span className="text-gray-500 text-sm">Direccion:</span> <span className="font-medium">{client.direccion || '-'}</span></div>
      <div><span className="text-gray-500 text-sm">Estatus:</span> <span className={client.estatus === 'ACTIVO' ? 'text-green-600 font-medium' : 'text-red-600'}>{client.estatus}</span></div>
      <div><span className="text-gray-500 text-sm">Limite de Credito:</span> <span className="font-medium">${Number(client.limiteCredito).toFixed(2)}</span></div>
      <div><span className="text-gray-500 text-sm">Saldo Actual:</span> <span className="font-medium">${Number(client.saldoActual).toFixed(2)}</span></div>
      <div><span className="text-gray-500 text-sm">Dias Credito:</span> <span className="font-medium">{client.diasCredito}</span></div>
      <div><span className="text-gray-500 text-sm">Lista de precios:</span> <span className="font-medium">{client.listaPrecio ? client.listaPrecio.nombre + (client.listaPrecio.activa ? '' : ' (inactiva)') : 'Sin lista (precio base)'}</span></div>
      <div><span className="text-gray-500 text-sm">Saldo Vencido:</span> <span className="font-medium text-red-600">${Number(client.saldoVencido || 0).toFixed(2)}</span></div>
      <div><span className="text-gray-500 text-sm">Contacto:</span> <span className="font-medium">{client.contactoNombre || '-'}</span></div>
      <div><span className="text-gray-500 text-sm">Ruta:</span> <span className="font-medium">{client.ruta || '-'} {client.diaVisita ? `/ ${client.diaVisita}` : ''}</span></div>
    </div>
  );
}

function ClientHistory({ clientId }: { clientId: number }) {
  const [page, setPage] = useState(1);

  const { data } = useQuery({
    queryKey: ['client-history', clientId, page],
    queryFn: () => salesApi.list({ clienteId: clientId, page, limit: 15 }).then((r: any) => r.data || r),
  });

  const sales = data?.data || [];
  const totalSales = data?.total || 0;
  const totalPages = data?.totalPages || 1;

  const monthlyData = useMonthlyVolume(sales, clientId);
  const topProducts = useTopProducts(sales);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card">
          <h3 className="text-sm font-semibold mb-3">Volumen de Compras (ultimos 12 meses)</h3>
          {monthlyData.length === 0 ? (
            <p className="text-center text-gray-400 py-8 text-sm">Sin datos para mostrar</p>
          ) : (
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={monthlyData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="mes" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} />
                <Tooltip formatter={(v: number) => `$${v.toFixed(2)}`} />
                <Bar dataKey="total" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="card">
          <h3 className="text-sm font-semibold mb-3">Productos Mas Comprados</h3>
          {topProducts.length === 0 ? (
            <p className="text-center text-gray-400 py-8 text-sm">Sin datos para mostrar</p>
          ) : (
            <ResponsiveContainer width="100%" height={250}>
              <PieChart>
                <Pie data={topProducts} dataKey="cantidad" nameKey="nombre" cx="50%" cy="50%" outerRadius={80} label={({ nombre }) => nombre.length > 15 ? nombre.slice(0, 15) + '...' : nombre}>
                  {topProducts.map((_, idx) => (
                    <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v: number) => `${v.toFixed(2)}`} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="card p-0 overflow-x-auto">
        <h3 className="text-sm font-semibold px-4 pt-4 pb-2">Historial de Ventas ({totalSales})</h3>
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3">Folio</th>
              <th className="text-left px-4 py-3">Fecha</th>
              <th className="text-right px-4 py-3">Total</th>
              <th className="text-center px-4 py-3">Estatus</th>
              <th className="text-left px-4 py-3">Productos</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {sales.length === 0 && <tr><td colSpan={5} className="text-center py-8 text-gray-400">Sin compras registradas</td></tr>}
            {sales.map((v: any) => (
              <tr key={v.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 font-mono">{v.folio}</td>
                <td className="px-4 py-3 text-gray-500">{new Date(v.createdAt).toLocaleDateString()}</td>
                <td className="px-4 py-3 text-right font-medium">${Number(v.total).toFixed(2)}</td>
                <td className="px-4 py-3 text-center">
                  <span className={v.estatus === 'COMPLETADA' ? 'badge-success text-xs' : 'badge-danger text-xs'}>{v.estatus}</span>
                </td>
                <td className="px-4 py-3 text-gray-500 text-xs">{v._count?.detalles || 0} items</td>
              </tr>
            ))}
          </tbody>
        </table>
        {totalPages > 1 && (
          <div className="flex justify-center gap-2 py-3 border-t">
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="btn-secondary text-xs px-3 py-1">Anterior</button>
            <span className="text-xs text-gray-500 py-1">Pagina {page} de {totalPages}</span>
            <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages} className="btn-secondary text-xs px-3 py-1">Siguiente</button>
          </div>
        )}
      </div>
    </div>
  );
}

function ClientEstadoCuenta({ clientId }: { clientId: number }) {
  const { data, isLoading } = useQuery({
    queryKey: ['estado-cuenta', clientId],
    queryFn: () => clientsApi.estadoCuenta(clientId).then((r) => r.data),
  });

  if (isLoading) return <div className="text-center py-8 text-gray-400">Cargando...</div>;
  if (!data) return null;

  const { cliente, movimientos, saldoActual, saldoVencido, limiteCredito } = data;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card text-center">
          <p className="text-sm text-gray-500">Saldo Actual</p>
          <p className={`text-2xl font-bold ${saldoActual > 0 ? 'text-red-600' : 'text-green-600'}`}>${saldoActual.toFixed(2)}</p>
        </div>
        <div className="card text-center">
          <p className="text-sm text-gray-500">Saldo Vencido</p>
          <p className={`text-2xl font-bold ${saldoVencido > 0 ? 'text-red-600' : 'text-gray-600'}`}>${saldoVencido.toFixed(2)}</p>
        </div>
        <div className="card text-center">
          <p className="text-sm text-gray-500">Limite de Credito</p>
          <p className="text-2xl font-bold text-primary-600">${limiteCredito.toFixed(2)}</p>
        </div>
      </div>

      <div className="card p-0 overflow-x-auto">
        <h3 className="text-sm font-semibold px-4 pt-4 pb-2">Movimientos</h3>
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3">Tipo</th>
              <th className="text-left px-4 py-3">Folio</th>
              <th className="text-left px-4 py-3">Concepto</th>
              <th className="text-right px-4 py-3">Monto</th>
              <th className="text-right px-4 py-3">Fecha</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {(!movimientos || movimientos.length === 0) && (
              <tr><td colSpan={5} className="text-center py-8 text-gray-400">Sin movimientos</td></tr>
            )}
            {movimientos?.map((m: any, idx: number) => (
              <tr key={idx} className="hover:bg-gray-50">
                <td className="px-4 py-3">
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${m.tipo === 'CARGO' ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'}`}>{m.tipo}</span>
                </td>
                <td className="px-4 py-3 font-mono text-xs">{m.folio}</td>
                <td className="px-4 py-3 text-gray-500 text-xs">{m.concepto}</td>
                <td className="px-4 py-3 text-right font-medium">${Number(m.monto).toFixed(2)}</td>
                <td className="px-4 py-3 text-right text-gray-500 text-xs">{new Date(m.fecha).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h3 className="text-sm font-semibold mb-3">Datos del Cliente</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
          <div><span className="text-gray-500">Codigo:</span> <span className="font-medium">{cliente?.codigo}</span></div>
          <div><span className="text-gray-500">RFC:</span> <span className="font-medium">{cliente?.rfc || '-'}</span></div>
          <div><span className="text-gray-500">Dias Credito:</span> <span className="font-medium">{cliente?.diasCredito}</span></div>
        </div>
      </div>
    </div>
  );
}

function useMonthlyVolume(sales: any[], clientId: number) {
  const { data: allSalesData } = useQuery({
    queryKey: ['all-client-sales', clientId],
    queryFn: () => salesApi.list({ clienteId: clientId, limit: 1000 }).then((r: any) => r.data || r),
    enabled: !!clientId,
  });

  const allSales = allSalesData?.data || [];

  const months: Record<string, number> = {};
  const now = new Date();
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    months[key] = 0;
  }

  allSales.forEach((v: any) => {
    const d = new Date(v.createdAt);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    if (months[key] !== undefined) {
      months[key] += Number(v.total);
    }
  });

  return Object.entries(months).map(([key, total]) => {
    const [y, m] = key.split('-');
    const meses = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    return { mes: meses[parseInt(m) - 1], total };
  });
}

function useTopProducts(sales: any[]) {
  const [topProducts, setTopProducts] = useState<{ nombre: string; cantidad: number }[]>([]);

  useQuery({
    queryKey: ['top-products-chart', sales.length],
    queryFn: async () => {
      if (sales.length === 0) return [];
      const productMap: Record<string, { nombre: string; cantidad: number }> = {};

      for (const sale of sales) {
        const detail = await import('@/services/api').then((m) =>
          m.api.get(`/sales/${sale.id}`).then((r: any) => r.data?.data || r.data)
        ).catch(() => null);
        if (!detail?.detalles) continue;
        for (const d of detail.detalles) {
          const name = d.producto?.descripcionCorta || `Producto #${d.productoId}`;
          if (!productMap[name]) productMap[name] = { nombre: name, cantidad: 0 };
          productMap[name].cantidad += Number(d.cantidad);
        }
      }

      const sorted = Object.values(productMap).sort((a, b) => b.cantidad - a.cantidad).slice(0, 8);
      setTopProducts(sorted);
      return sorted;
    },
    enabled: sales.length > 0,
  });

  return topProducts;
}
