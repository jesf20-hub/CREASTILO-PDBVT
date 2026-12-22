import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { autorizacionesApi } from '@/services/api';
import { ShieldCheck, KeyRound } from 'lucide-react';
import toast from 'react-hot-toast';

const ACCIONES: Record<string, string> = {
  CANCELAR_VENTA: 'Cancelación de venta',
  RETIRO_CAJA: 'Retiro de efectivo',
  BAJO_MARGEN: 'Precio abajo del margen',
  CREDITO_EXCEDIDO: 'Crédito excedido',
};

const nombre = (u: any) => (u ? `${u.nombre} ${u.apellidos ?? ''}`.trim() : '—');
const dinero = (n: any) => (n == null ? '—' : `$${Number(n).toFixed(2)}`);

/** Reporte de operaciones autorizadas con PIN de supervisor, y "Mi PIN". */
export default function AutorizacionesPage() {
  const hoy = new Date().toISOString().slice(0, 10);
  const haceUnMes = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const [filtros, setFiltros] = useState({ accion: '', desde: haceUnMes, hasta: hoy, page: 1 });

  const { data, isLoading, isError } = useQuery({
    queryKey: ['autorizaciones', filtros],
    queryFn: () => autorizacionesApi.list({ ...filtros, accion: filtros.accion || undefined }).then((r) => r.data),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title flex items-center gap-2"><ShieldCheck className="w-6 h-6" /> Autorizaciones</h1>
        <p className="text-sm text-gray-500">Cancelaciones, retiros, ventas abajo del margen y crédito excedido, con quién pidió y quién autorizó.</p>
      </div>

      <MiPin />

      <div className="card flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="f-accion" className="block text-xs font-medium text-gray-500 mb-1">Operación</label>
          <select id="f-accion" value={filtros.accion} onChange={(e) => setFiltros({ ...filtros, accion: e.target.value, page: 1 })} className="input-field">
            <option value="">Todas</option>
            {Object.entries(ACCIONES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="f-desde" className="block text-xs font-medium text-gray-500 mb-1">Desde</label>
          <input id="f-desde" type="date" value={filtros.desde} onChange={(e) => setFiltros({ ...filtros, desde: e.target.value, page: 1 })} className="input-field" />
        </div>
        <div>
          <label htmlFor="f-hasta" className="block text-xs font-medium text-gray-500 mb-1">Hasta</label>
          <input id="f-hasta" type="date" value={filtros.hasta} onChange={(e) => setFiltros({ ...filtros, hasta: e.target.value, page: 1 })} className="input-field" />
        </div>
      </div>

      {data?.resumen?.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {data.resumen.map((r: any) => (
            <div key={r.accion} className="card">
              <div className="text-xs text-gray-500">{ACCIONES[r.accion] ?? r.accion}</div>
              <div className="text-2xl font-bold tabular-nums">{r.cantidad}</div>
              <div className="text-xs text-gray-500 tabular-nums">{dinero(r.monto)}</div>
            </div>
          ))}
        </div>
      )}

      <div className="card p-0 overflow-x-auto">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              {['Fecha', 'Operación', 'Monto', 'Pidió', 'Autorizó', 'Detalle'].map((h) => (
                <th key={h} className={`px-4 py-3 text-sm font-medium text-gray-500 ${h === 'Monto' ? 'text-right' : 'text-left'}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading && <tr><td colSpan={6} className="text-center py-8 text-gray-400">Cargando…</td></tr>}
            {isError && <tr><td colSpan={6} className="text-center py-8 text-red-500">No se pudo cargar el reporte.</td></tr>}
            {data?.data?.length === 0 && <tr><td colSpan={6} className="text-center py-8 text-gray-400">No hay autorizaciones en estas fechas</td></tr>}
            {data?.data?.map((a: any) => (
              <tr key={a.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 text-sm text-gray-500 whitespace-nowrap">{new Date(a.createdAt).toLocaleString()}</td>
                <td className="px-4 py-3 text-sm">{ACCIONES[a.accion] ?? a.accion}</td>
                <td className="px-4 py-3 text-sm text-right tabular-nums">{dinero(a.monto)}</td>
                <td className="px-4 py-3 text-sm">{nombre(a.solicitadoPor)}</td>
                <td className="px-4 py-3 text-sm">
                  {nombre(a.autorizadoPor)}
                  {a.autorizadoPorId === a.solicitadoPorId && <span className="ml-1 text-xs text-gray-400">(él mismo)</span>}
                </td>
                <td className="px-4 py-3 text-sm text-gray-600">{a.detalle}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data && data.totalPages > 1 && (
        <div className="flex justify-end items-center gap-3 text-sm">
          <button className="btn-secondary" disabled={filtros.page <= 1} onClick={() => setFiltros({ ...filtros, page: filtros.page - 1 })}>Anterior</button>
          <span>Página {data.page} de {data.totalPages}</span>
          <button className="btn-secondary" disabled={filtros.page >= data.totalPages} onClick={() => setFiltros({ ...filtros, page: filtros.page + 1 })}>Siguiente</button>
        </div>
      )}
    </div>
  );
}

/** El supervisor pone o cambia su PIN. Solo aparece a quien puede autorizar. */
function MiPin() {
  const queryClient = useQueryClient();
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');

  const { data: estado } = useQuery({
    queryKey: ['mi-pin'],
    queryFn: () => autorizacionesApi.miPin().then((r) => r.data),
  });

  const guardar = useMutation({
    mutationFn: (quitar: boolean) => autorizacionesApi.cambiarMiPin({ password, pin: quitar ? '' : pin }),
    onSuccess: (_r, quitar) => {
      toast.success(quitar ? 'PIN quitado' : 'PIN guardado');
      setPassword('');
      setPin('');
      queryClient.invalidateQueries({ queryKey: ['mi-pin'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'No se pudo guardar el PIN'),
  });

  if (!estado?.puedeAutorizar) return null;

  return (
    <div className="card">
      <h2 className="font-semibold flex items-center gap-2 mb-1"><KeyRound className="w-4 h-4" /> Mi PIN de supervisor</h2>
      <p className="text-sm text-gray-500 mb-3">
        {estado.tienePin ? 'Ya tienes PIN. Puedes cambiarlo o quitarlo.' : 'Aún no tienes PIN: los cajeros no podrán pedirte autorizaciones.'}
        {' '}Cuando tú operas la caja no te lo pide.
      </p>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); guardar.mutate(false); }}>
        <div>
          <label htmlFor="mi-pin" className="block text-xs font-medium text-gray-500 mb-1">PIN nuevo (4 a 6 números)</label>
          <input id="mi-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} className="input-field w-40" />
        </div>
        <div>
          <label htmlFor="mi-pass" className="block text-xs font-medium text-gray-500 mb-1">Tu contraseña</label>
          <input id="mi-pass" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="input-field w-56" required />
        </div>
        <button type="submit" className="btn-primary" disabled={!/^\d{4,6}$/.test(pin) || !password || guardar.isPending}>Guardar PIN</button>
        {estado.tienePin && (
          <button type="button" className="btn-secondary" disabled={!password || guardar.isPending} onClick={() => guardar.mutate(true)}>Quitar PIN</button>
        )}
      </form>
    </div>
  );
}
