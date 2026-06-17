import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { clientsApi } from '@/services/api';
import { Search, Download } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '@/services/api';

interface Movimiento {
  tipo: 'CARGO' | 'ABONO';
  fecha: string;
  folio: string;
  monto: number;
  concepto: string;
}

export default function EstadoCuentaPage() {
  const [searchClient, setSearchClient] = useState('');
  const [selectedClientId, setSelectedClientId] = useState<number | null>(null);
  const [showDropdown, setShowDropdown] = useState(false);

  const { data: clientSearch } = useQuery({
    queryKey: ['clients-search', searchClient],
    queryFn: () => clientsApi.list({ search: searchClient, limit: 20 }).then((r) => r.data?.data || r.data || []),
    enabled: searchClient.length >= 2,
  });

  const { data: estado, isLoading } = useQuery({
    queryKey: ['estado-cuenta', selectedClientId],
    queryFn: () => clientsApi.estadoCuenta(selectedClientId!).then((r) => r.data),
    enabled: !!selectedClientId,
  });

  const movimientos = useMemo(() => {
    if (!estado?.movimientos) return [];
    let running = 0;
    return [...(estado.movimientos as Movimiento[])]
      .sort((a, b) => new Date(a.fecha).getTime() - new Date(b.fecha).getTime())
      .map((m) => {
        if (m.tipo === 'CARGO') running += m.monto;
        else running -= m.monto;
        return { ...m, saldo: running };
      })
      .reverse();
  }, [estado]);

  const totalCargos = useMemo(() => {
    return (estado?.movimientos || [])
      .filter((m: Movimiento) => m.tipo === 'CARGO')
      .reduce((s: number, m: Movimiento) => s + m.monto, 0);
  }, [estado]);

  const totalAbonos = useMemo(() => {
    return (estado?.movimientos || [])
      .filter((m: Movimiento) => m.tipo === 'ABONO')
      .reduce((s: number, m: Movimiento) => s + m.monto, 0);
  }, [estado]);

  const handleExport = async () => {
    if (!selectedClientId || !estado) return;
    try {
      const params = new URLSearchParams({ format: 'xls' }).toString();
      const response = await api.get(`/reports/export/clients/estado-cuenta/${selectedClientId}?${params}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `estado-cuenta-${estado.cliente?.codigo || selectedClientId}.xls`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success('Exportado');
    } catch {
      toast.error('Error al exportar');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Estado de Cuenta</h1>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
        <input
          type="text"
          placeholder="Buscar cliente..."
          value={searchClient}
          onChange={(e) => { setSearchClient(e.target.value); setShowDropdown(true); }}
          onFocus={() => setShowDropdown(true)}
          onBlur={() => setTimeout(() => setShowDropdown(false), 200)}
          className="input-field pl-10"
        />
        {showDropdown && Array.isArray(clientSearch) && clientSearch.length > 0 && (
          <div className="absolute z-10 mt-1 w-full bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg max-h-60 overflow-y-auto">
            {clientSearch.map((c: any) => (
              <button
                key={c.id}
                onClick={() => { setSelectedClientId(c.id); setSearchClient(c.razonSocial || c.nombreComercial); setShowDropdown(false); }}
                className="w-full text-left px-4 py-2.5 text-sm hover:bg-gray-100 dark:hover:bg-gray-700"
              >
                <span className="font-medium">{c.razonSocial || c.nombreComercial}</span>
                <span className="text-gray-400 ml-2 text-xs">{c.rfc || c.codigo}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {isLoading && (
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
        </div>
      )}

      {!selectedClientId && !isLoading && (
        <div className="card text-center py-12 text-gray-400">
          Selecciona un cliente para ver su estado de cuenta
        </div>
      )}

      {estado && (
        <>
          <div className="card grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <p className="text-sm text-gray-500">Cliente</p>
              <p className="font-semibold text-lg">{estado.cliente?.razonSocial || estado.cliente?.nombreComercial}</p>
              <p className="text-sm text-gray-400">{estado.cliente?.rfc} | {estado.cliente?.codigo}</p>
            </div>
            <div>
              <p className="text-sm text-gray-500">Límite de Crédito</p>
              <p className="font-semibold text-lg">${estado.limiteCredito?.toLocaleString()}</p>
            </div>
            <div>
              <p className="text-sm text-gray-500">Saldo Actual</p>
              <p className={`font-semibold text-lg ${estado.saldoActual > 0 ? 'text-red-600' : 'text-green-600'}`}>
                ${estado.saldoActual?.toLocaleString()}
              </p>
              {estado.saldoVencido > 0 && (
                <p className="text-xs text-red-500">Vencido: ${estado.saldoVencido?.toLocaleString()}</p>
              )}
            </div>
          </div>

          <div className="flex justify-end">
            <button onClick={handleExport} className="btn-secondary text-xs flex items-center gap-1">
              <Download className="w-3 h-3" /> Exportar Excel
            </button>
          </div>

          <div className="card p-0 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 dark:bg-gray-750 border-b">
                  <tr>
                    <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Tipo</th>
                    <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Fecha</th>
                    <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Folio</th>
                    <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Concepto</th>
                    <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Cargo</th>
                    <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Abono</th>
                    <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Saldo</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {movimientos.length === 0 && (
                    <tr><td colSpan={7} className="text-center py-8 text-gray-400">Sin movimientos</td></tr>
                  )}
                  {movimientos.map((m, i) => (
                    <tr key={i} className="hover:bg-gray-50 dark:hover:bg-gray-750">
                      <td className="px-4 py-3">
                        <span className={m.tipo === 'CARGO' ? 'badge-danger' : 'badge-success'}>
                          {m.tipo}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-500">
                        {new Date(m.fecha).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-sm font-mono">{m.folio || '-'}</td>
                      <td className="px-4 py-3 text-sm">{m.concepto}</td>
                      <td className="px-4 py-3 text-sm text-right text-red-600 font-medium">
                        {m.tipo === 'CARGO' ? `$${m.monto.toLocaleString()}` : ''}
                      </td>
                      <td className="px-4 py-3 text-sm text-right text-green-600 font-medium">
                        {m.tipo === 'ABONO' ? `$${m.monto.toLocaleString()}` : ''}
                      </td>
                      <td className="px-4 py-3 text-sm text-right font-medium">
                        ${m.saldo.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="text-center">
                <p className="text-sm text-gray-500">Total Cargos</p>
                <p className="text-xl font-bold text-red-600">${totalCargos.toLocaleString()}</p>
              </div>
              <div className="text-center">
                <p className="text-sm text-gray-500">Total Abonos</p>
                <p className="text-xl font-bold text-green-600">${totalAbonos.toLocaleString()}</p>
              </div>
              <div className="text-center">
                <p className="text-sm text-gray-500">Saldo Actual</p>
                <p className={`text-xl font-bold ${estado.saldoActual > 0 ? 'text-red-600' : 'text-green-600'}`}>
                  ${estado.saldoActual?.toLocaleString()}
                </p>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
