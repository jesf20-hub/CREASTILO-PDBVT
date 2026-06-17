import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { auditApi } from '@/services/api';
import { Filter, X } from 'lucide-react';

export default function AuditPage() {
  const [page, setPage] = useState(1);
  const [filtroAccion, setFiltroAccion] = useState('');
  const [filtroRecurso, setFiltroRecurso] = useState('');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [showFiltros, setShowFiltros] = useState(false);

  const params: any = { page, limit: 30 };
  if (filtroAccion) params.accion = filtroAccion;
  if (filtroRecurso) params.recursoTipo = filtroRecurso;
  if (fechaInicio) params.fechaInicio = fechaInicio;
  if (fechaFin) params.fechaFin = fechaFin;

  const { data, isLoading } = useQuery({
    queryKey: ['audit', page, filtroAccion, filtroRecurso, fechaInicio, fechaFin],
    queryFn: () => auditApi.list(params).then((r) => r.data),
    refetchInterval: 30000,
  });

  const limpiarFiltros = () => {
    setFiltroAccion('');
    setFiltroRecurso('');
    setFechaInicio('');
    setFechaFin('');
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Bitácora de Auditoría</h1>
        <button onClick={() => setShowFiltros(!showFiltros)} className="btn-secondary flex items-center gap-2 text-sm">
          <Filter className="w-4 h-4" /> Filtros {(filtroAccion || filtroRecurso || fechaInicio) && <span className="badge-info text-xs ml-1">Activos</span>}
        </button>
      </div>

      {showFiltros && (
        <div className="card">
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            <input type="text" placeholder="Acción (ej: LOGIN, CREATE)" value={filtroAccion} onChange={(e) => setFiltroAccion(e.target.value)} className="input-field text-sm" />
            <input type="text" placeholder="Recurso (ej: users, sales)" value={filtroRecurso} onChange={(e) => setFiltroRecurso(e.target.value)} className="input-field text-sm" />
            <input type="date" value={fechaInicio} onChange={(e) => setFechaInicio(e.target.value)} className="input-field text-sm" title="Fecha inicio" />
            <input type="date" value={fechaFin} onChange={(e) => setFechaFin(e.target.value)} className="input-field text-sm" title="Fecha fin" />
            <button onClick={limpiarFiltros} className="btn-secondary text-sm flex items-center justify-center gap-1"><X className="w-4 h-4" /> Limpiar</button>
          </div>
        </div>
      )}

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Fecha/Hora</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Usuario</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Acción</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Recurso</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">ID</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Nivel</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? <tr><td colSpan={6} className="text-center py-8 text-gray-400">Cargando...</td></tr> :
             data?.data?.map((entry: any) => (
              <tr key={entry.id} className="hover:bg-gray-50 text-sm">
                <td className="px-4 py-3 text-gray-500">{new Date(entry.createdAt).toLocaleString()}</td>
                <td className="px-4 py-3">{entry.usuario?.nombre ? `${entry.usuario.nombre} ${entry.usuario.apellidos}` : entry.username || 'Sistema'}</td>
                <td className="px-4 py-3"><span className="font-mono text-xs bg-gray-100 px-2 py-1 rounded">{entry.accion}</span></td>
                <td className="px-4 py-3 text-gray-500">{entry.recursoTipo}</td>
                <td className="px-4 py-3 font-mono text-gray-400">{entry.recursoId || '-'}</td>
                <td className="px-4 py-3 text-center">
                  <span className={`badge-${entry.nivel === 'ERROR' || entry.nivel === 'CRITICAL' ? 'danger' : entry.nivel === 'WARNING' ? 'warning' : 'info'}`}>{entry.nivel}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data && <div className="flex justify-between text-sm text-gray-500"><span>Pág {data.page} de {data.totalPages} ({data.total} registros)</span>
        <div className="flex gap-2">
          <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="btn-secondary text-sm">Anterior</button>
          <button onClick={() => setPage((p) => p + 1)} disabled={page >= data.totalPages} className="btn-secondary text-sm">Siguiente</button>
        </div>
      </div>}
    </div>
  );
}
