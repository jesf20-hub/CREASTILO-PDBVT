import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motivosApi } from '@/services/api';
import { ListChecks, Plus, Edit2, X } from 'lucide-react';
import toast from 'react-hot-toast';

interface Motivo {
  id: number;
  tipo: string;
  descripcion: string;
  activo: boolean;
  evitable: boolean;
  codigo?: string | null;
}

const TIPOS: { valor: string; nombre: string; uso: string }[] = [
  { valor: 'CANCELACION', nombre: 'Cancelación', uso: 'Al cancelar una venta' },
  { valor: 'DEVOLUCION', nombre: 'Devolución', uso: 'Al devolver mercancía' },
  { valor: 'RETIRO', nombre: 'Retiro de caja', uso: 'Al sacar efectivo de la caja' },
  { valor: 'AJUSTE', nombre: 'Ajuste', uso: 'Ajustes de inventario' },
  { valor: 'MERMA', nombre: 'Merma', uso: 'Producto que se pierde' },
  { valor: 'TRASPASO', nombre: 'Traspaso', uso: 'Envíos entre almacenes' },
  { valor: 'VISITA', nombre: 'Visita sin venta', uso: 'Cuando el vendedor no vende' },
  { valor: 'NO_ENTREGA', nombre: 'No entregado', uso: 'Cuando el chofer no puede entregar un pedido' },
];

export default function MotivosPage() {
  const queryClient = useQueryClient();
  const [tipo, setTipo] = useState('CANCELACION');
  const [editando, setEditando] = useState<Motivo | null>(null);
  const [nuevo, setNuevo] = useState(false);
  const [descripcion, setDescripcion] = useState('');
  const [evitable, setEvitable] = useState(true);

  const { data: motivos, isLoading } = useQuery<Motivo[]>({
    queryKey: ['motivos', tipo, 'todos'],
    queryFn: () => motivosApi.list(tipo, true).then((r) => r.data),
  });

  const refrescar = () => queryClient.invalidateQueries({ queryKey: ['motivos'] });
  const error = (err: any) => toast.error(err?.response?.data?.message || 'No se pudo guardar');

  const crear = useMutation({
    mutationFn: () => motivosApi.create({ tipo, descripcion, ...(tipo === 'MERMA' ? { evitable } : {}) }),
    onSuccess: () => { toast.success('Motivo agregado'); cerrar(); refrescar(); },
    onError: error,
  });
  const actualizar = useMutation({
    mutationFn: ({ id, data }: { id: number; data: { descripcion?: string; activo?: boolean; evitable?: boolean } }) => motivosApi.update(id, data),
    onSuccess: () => { cerrar(); refrescar(); },
    onError: error,
  });

  const cerrar = () => { setNuevo(false); setEditando(null); setDescripcion(''); setEvitable(true); };
  const esMerma = tipo === 'MERMA';
  const tipoActual = TIPOS.find((t) => t.valor === tipo)!;

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="page-title flex items-center gap-2"><ListChecks className="w-6 h-6" /> Motivos</h1>
          <p className="text-sm text-gray-500">Las opciones que se eligen al cancelar, devolver, retirar efectivo, registrar mermas o visitas, y en el reparto.</p>
        </div>
        <button onClick={() => { cerrar(); setNuevo(true); }} className="btn-primary flex items-center gap-2"><Plus className="w-4 h-4" /> Nuevo motivo</button>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Tipo de motivo">
        {TIPOS.map((t) => (
          <button
            key={t.valor}
            role="tab"
            aria-selected={tipo === t.valor}
            onClick={() => setTipo(t.valor)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium ${tipo === t.valor ? 'bg-primary-600 text-white' : 'bg-gray-100 hover:bg-gray-200'}`}
          >
            {t.nombre}
          </button>
        ))}
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="px-4 py-3 border-b bg-gray-50 text-sm text-gray-600">{tipoActual.uso}</div>
        <table className="w-full">
          <thead className="border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Motivo</th>
              {esMerma && <th className="text-center px-4 py-3 text-sm font-medium text-gray-500 w-32">¿Evitable?</th>}
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500 w-28">Estado</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500 w-40">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading && <tr><td colSpan={esMerma ? 4 : 3} className="text-center py-8 text-gray-400">Cargando…</td></tr>}
            {!isLoading && motivos?.length === 0 && <tr><td colSpan={esMerma ? 4 : 3} className="text-center py-8 text-gray-400">Sin motivos de este tipo</td></tr>}
            {motivos?.map((m) => (
              <tr key={m.id} className={m.activo ? '' : 'text-gray-400'}>
                <td className="px-4 py-3 text-sm">
                  {m.descripcion}
                  {m.codigo && (
                    <span className="ml-2 text-xs text-gray-400" title="El sistema lo usa solo (por ejemplo, al dar de baja un lote caducado). Se le puede cambiar el nombre.">
                      · sistema
                    </span>
                  )}
                </td>
                {esMerma && <td className="px-4 py-3 text-center text-sm">{m.evitable ? 'Sí' : 'No'}</td>}
                <td className="px-4 py-3 text-center">
                  <span className={m.activo ? 'badge-success' : 'badge-danger'}>{m.activo ? 'Activo' : 'Inactivo'}</span>
                </td>
                <td className="px-4 py-3 text-right space-x-3">
                  <button onClick={() => { setEditando(m); setDescripcion(m.descripcion); setEvitable(m.evitable); }} className="text-primary-600 text-sm inline-flex items-center gap-1" aria-label={`Editar ${m.descripcion}`}>
                    <Edit2 className="w-4 h-4" /> Editar
                  </button>
                  <button onClick={() => actualizar.mutate({ id: m.id, data: { activo: !m.activo } })} className="text-sm text-gray-600 hover:underline">
                    {m.activo ? 'Desactivar' : 'Activar'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">Los motivos no se borran: las ventas y retiros anteriores los siguen citando. Desactívalos para que ya no aparezcan.</p>

      {(nuevo || editando) && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={cerrar}>
          <div className="bg-white rounded-xl p-6 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-semibold">{editando ? 'Editar motivo' : `Nuevo motivo de ${tipoActual.nombre.toLowerCase()}`}</h3>
              <button onClick={cerrar} aria-label="Cerrar"><X className="w-5 h-5" /></button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (editando) actualizar.mutate({ id: editando.id, data: { descripcion, ...(esMerma ? { evitable } : {}) } });
                else crear.mutate();
              }}
            >
              <label htmlFor="motivo-desc" className="block text-sm font-medium mb-1">Descripción</label>
              <input id="motivo-desc" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} className="input-field mb-4" minLength={2} maxLength={150} required autoFocus />
              {esMerma && (
                <label className="flex items-start gap-2 text-sm mb-4">
                  <input type="checkbox" checked={evitable} onChange={(e) => setEvitable(e.target.checked)} className="mt-0.5" />
                  <span>Se podía evitar <span className="block text-xs text-gray-500">Ej. caducó o se maltrató. Un robo o un siniestro no.</span></span>
                </label>
              )}
              <button type="submit" className="btn-primary w-full" disabled={crear.isPending || actualizar.isPending}>Guardar</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
