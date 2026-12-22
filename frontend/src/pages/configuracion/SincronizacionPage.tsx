import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, KeyRound, Copy, Ban, Store, Cloud, AlertTriangle, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { syncApi } from '@/services/api';

type Estado = 'SIN_CONFIGURAR' | 'DESACTIVADA' | 'AL_DIA' | 'CON_RETRASO' | 'SIN_CONEXION' | 'CON_ERROR';

const ETIQUETA: Record<Estado, { t: string; c: string }> = {
  AL_DIA: { t: 'Al día', c: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300' },
  CON_RETRASO: { t: 'Con retraso', c: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' },
  SIN_CONEXION: { t: 'Sin conexión', c: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300' },
  CON_ERROR: { t: 'Con error', c: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300' },
  DESACTIVADA: { t: 'Desactivada', c: 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-300' },
  SIN_CONFIGURAR: { t: 'Trabaja en línea', c: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400' },
};

const msg = (e: any) => e?.response?.data?.message || e?.message || 'Error';
const cuando = (f?: string | null) => (f ? new Date(f).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : '—');

export default function SincronizacionPage() {
  const { data: estado, isLoading } = useQuery({ queryKey: ['sync-estado'], queryFn: () => syncApi.estado().then((r) => r.data), refetchInterval: 15000 });
  if (isLoading) return <div className="p-6 text-gray-500">Cargando…</div>;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Sincronización de sucursales</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Una sucursal con servidor propio vende aunque se caiga el internet y se pone al día con el servidor principal cuando vuelve.
        </p>
      </div>
      {estado?.modo === 'TIENDA' ? <VistaTienda estado={estado} /> : <VistaPrincipal />}
    </div>
  );
}

function VistaTienda({ estado }: { estado: any }) {
  const qc = useQueryClient();
  const ahora = useMutation({
    mutationFn: () => syncApi.ahora().then((r) => r.data),
    onSuccess: (e) => {
      qc.setQueryData(['sync-estado'], e);
      if (e.ultimoError) toast.error(e.ultimoError); else toast.success('Sincronizada');
    },
    onError: (e) => toast.error(msg(e)),
  });
  const conError = !!estado.ultimoError;
  return (
    <div className="card space-y-4">
      <div className="flex items-center gap-2 font-semibold"><Store className="h-4 w-4" /> Este servidor es la tienda de la sucursal {estado.sucursalId}</div>
      <div className={`flex items-start gap-2 rounded-lg p-3 text-sm ${conError ? 'bg-red-50 text-red-800 dark:bg-red-900/30 dark:text-red-300' : 'bg-green-50 text-green-800 dark:bg-green-900/30 dark:text-green-300'}`}>
        {conError ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : <Cloud className="mt-0.5 h-4 w-4 shrink-0" />}
        <span>
          {conError
            ? <>No se pudo sincronizar: {estado.ultimoError}. La tienda sigue vendiendo; lo pendiente sube cuando vuelva la conexión.</>
            : <>Conectada con el servidor principal ({estado.servidor}).</>}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
        <Dato t="Por subir" v={String(estado.pendientes)} />
        <Dato t="Última bajada" v={cuando(estado.ultimaBajada)} />
        <Dato t="Última subida" v={cuando(estado.ultimaSubida)} />
        <Dato t="Último intento" v={cuando(estado.ultimoIntento)} />
      </div>
      <button className="btn-primary flex items-center gap-2" disabled={ahora.isPending || estado.sincronizando} onClick={() => ahora.mutate()}>
        <RefreshCw className={`h-4 w-4 ${ahora.isPending ? 'animate-spin' : ''}`} /> {ahora.isPending ? 'Sincronizando…' : 'Sincronizar ahora'}
      </button>
      <p className="text-xs text-gray-500 dark:text-gray-400">
        Productos, precios, clientes, usuarios y permisos se editan en el principal y llegan aquí solos. Desde aquí suben las ventas, los cortes, los clientes nuevos y las existencias.
      </p>
    </div>
  );
}

function VistaPrincipal() {
  const qc = useQueryClient();
  const [token, setToken] = useState<{ sucursalId: number; token: string } | null>(null);
  const { data } = useQuery({ queryKey: ['sync-tiendas'], queryFn: () => syncApi.tiendas().then((r) => r.data), refetchInterval: 30000 });
  const tiendas: any[] = data?.tiendas ?? [];
  const generar = useMutation({
    mutationFn: (id: number) => syncApi.generarToken(id).then((r) => r.data),
    onSuccess: (t) => { setToken(t); qc.invalidateQueries({ queryKey: ['sync-tiendas'] }); },
    onError: (e) => toast.error(msg(e)),
  });
  const desactivar = useMutation({
    mutationFn: (id: number) => syncApi.desactivar(id),
    onSuccess: () => { toast.success('Sincronización desactivada'); qc.invalidateQueries({ queryKey: ['sync-tiendas'] }); },
    onError: (e) => toast.error(msg(e)),
  });
  const pedirToken = (t: any) => {
    if (t.configurada && !window.confirm(`¿Cambiar el token de ${t.nombre}? Su servidor dejará de conectarse hasta que le pongas el nuevo.`)) return;
    generar.mutate(t.sucursalId);
  };

  return (
    <>
      <div className="card p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-600 dark:bg-gray-800 dark:text-gray-300">
            <tr>
              <th className="px-4 py-2">Sucursal</th><th className="px-4 py-2">Estado</th><th className="px-4 py-2">Último contacto</th>
              <th className="px-4 py-2">Por subir</th><th className="px-4 py-2">Último error</th><th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody>
            {tiendas.map((t) => {
              const e = ETIQUETA[t.estado as Estado] ?? ETIQUETA.SIN_CONFIGURAR;
              return (
                <tr key={t.sucursalId} className="border-t border-gray-100 dark:border-gray-700">
                  <td className="px-4 py-2"><div className="font-medium">{t.nombre}</div><div className="text-xs text-gray-500">{t.codigo}</div></td>
                  <td className="px-4 py-2"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${e.c}`}>{e.t}</span></td>
                  <td className="px-4 py-2">{cuando(t.ultimoContacto)}</td>
                  <td className="px-4 py-2">{t.configurada ? t.pendientes : '—'}</td>
                  <td className="max-w-xs px-4 py-2 text-xs text-red-600 dark:text-red-400">{t.ultimoError ?? ''}</td>
                  <td className="px-4 py-2">
                    <div className="flex justify-end gap-2">
                      <button className="btn-secondary flex items-center gap-1 text-sm" disabled={generar.isPending} onClick={() => pedirToken(t)}>
                        <KeyRound className="h-4 w-4" /> {t.configurada ? 'Cambiar token' : 'Dar servidor propio'}
                      </button>
                      {t.configurada && t.activo && (
                        <button className="btn-secondary flex items-center gap-1 text-sm" title="Dejar de aceptar su sincronización"
                          onClick={() => window.confirm(`¿Desactivar la sincronización de ${t.nombre}?`) && desactivar.mutate(t.sucursalId)}>
                          <Ban className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500 dark:text-gray-400">
        Al día: habló con este servidor en los últimos 5 minutos. Con retraso: hace más de 5. Sin conexión: hace más de una hora.
      </p>
      {token && <ModalToken datos={token} onClose={() => setToken(null)} />}
    </>
  );
}

function ModalToken({ datos, onClose }: { datos: { sucursalId: number; token: string }; onClose: () => void }) {
  const config = [
    'ERP_MODO=TIENDA',
    `ERP_SUCURSAL_ID=${datos.sucursalId}`,
    `ERP_NUBE_URL=${window.location.origin}`,
    `ERP_SYNC_TOKEN=${datos.token}`,
  ].join('\n');
  const copiar = async () => {
    try { await navigator.clipboard.writeText(config); toast.success('Copiado'); } catch { toast.error('No se pudo copiar; selecciónalo a mano'); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-label="Token de la tienda">
      <div className="card w-full max-w-xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold"><KeyRound className="h-4 w-4" /> Configuración del servidor de la tienda</div>
          <button onClick={onClose} aria-label="Cerrar"><X className="h-5 w-5" /></button>
        </div>
        <p className="text-sm text-amber-700 dark:text-amber-300">
          El token se muestra sólo esta vez. Ponlo en el archivo .env del servidor de la tienda y reinícialo. Si se pierde, genera otro.
        </p>
        <pre className="overflow-x-auto rounded-lg bg-gray-900 p-3 text-xs text-green-300">{config}</pre>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          La base de datos de la tienda empieza vacía (sólo <code>npx prisma db push</code>, sin el seed): al arrancar baja usuarios, catálogos y sus existencias.
          Revisa que ERP_NUBE_URL sea la dirección con la que la tienda llega a este servidor.
        </p>
        <div className="flex justify-end gap-2">
          <button className="btn-secondary flex items-center gap-2 text-sm" onClick={copiar}><Copy className="h-4 w-4" /> Copiar</button>
          <button className="btn-primary" onClick={onClose}>Listo</button>
        </div>
      </div>
    </div>
  );
}

function Dato({ t, v }: { t: string; v: string }) {
  return (
    <div className="rounded-lg bg-gray-50 p-3 dark:bg-gray-800">
      <div className="text-xs text-gray-500 dark:text-gray-400">{t}</div>
      <div className="font-medium">{v}</div>
    </div>
  );
}
