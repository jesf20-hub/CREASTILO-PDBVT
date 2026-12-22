import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Filter, Plus, Save, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { reportsApi } from '@/services/api';
import {
  MAX_CONDICIONES, OPERADORES, completa, describir, etiquetaOperador,
  type Campo, type Condicion, type Filtros,
} from '@/lib/condiciones';

/**
 * Panel de filtro avanzado y "Mis filtros" (ADR-014). Se edita un borrador; la tabla sólo
 * cambia al aplicar. Un filtro guardado no trae fechas: el periodo es el de la pantalla.
 */
export default function FiltroAvanzado({ reporte, campos, filtros, onCambiar }: {
  reporte: string;
  campos: Record<string, Campo>;
  filtros: Filtros;
  onCambiar: (f: Filtros) => void;
}) {
  const qc = useQueryClient();
  const [abierto, setAbierto] = useState(false);
  const [borrador, setBorrador] = useState<Filtros>(filtros);
  const [guardadoId, setGuardadoId] = useState('');
  const [nombre, setNombre] = useState('');

  useEffect(() => { setBorrador(filtros); }, [filtros]);
  useEffect(() => { setGuardadoId(''); setAbierto(false); }, [reporte]);

  const { data: guardados = [] } = useQuery({
    queryKey: ['mis-filtros', reporte],
    queryFn: () => reportsApi.filtros(reporte).then((r) => r.data),
  });
  const error = (e: any, def: string) => {
    const m = e?.response?.data?.message;
    toast.error(Array.isArray(m) ? m.join(', ') : m || def);
  };
  const guardar = useMutation({
    mutationFn: () => reportsApi.guardarFiltro({ reporte, nombre: nombre.trim(), filtros: borrador }),
    onSuccess: (r: any) => {
      toast.success(`Filtro "${r.data.nombre}" guardado`);
      setGuardadoId(String(r.data.id)); setNombre('');
      qc.invalidateQueries({ queryKey: ['mis-filtros', reporte] });
      onCambiar(borrador);
    },
    onError: (e) => error(e, 'No se pudo guardar el filtro'),
  });
  const borrar = useMutation({
    mutationFn: () => reportsApi.borrarFiltro(Number(guardadoId)),
    onSuccess: () => { toast.success('Filtro borrado'); setGuardadoId(''); qc.invalidateQueries({ queryKey: ['mis-filtros', reporte] }); },
    onError: (e) => error(e, 'No se pudo borrar'),
  });

  const usar = (id: string) => {
    setGuardadoId(id);
    const g = guardados.find((x: any) => String(x.id) === id);
    if (g) { setBorrador(g.filtros); onCambiar(g.filtros); }
  };

  const claves = Object.keys(campos);
  const setCond = (i: number, c: Partial<Condicion>) =>
    setBorrador({ ...borrador, condiciones: borrador.condiciones.map((x, j) => (j === i ? { ...x, ...c } : x)) });
  const agregar = () => {
    const f = claves[0];
    setBorrador({ ...borrador, condiciones: [...borrador.condiciones, { f, op: OPERADORES[campos[f].tipo][0], v: '' }] });
  };
  const activas = filtros.condiciones.filter((c) => completa(c, campos[c.f]));

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-secondary flex items-center gap-2" onClick={() => setAbierto(!abierto)} aria-expanded={abierto}>
          <Filter className="w-4 h-4" /> Filtro avanzado{activas.length ? ` (${activas.length})` : ''}
        </button>
        <select className="input-field w-56" aria-label="Mis filtros" value={guardadoId} onChange={(e) => usar(e.target.value)}>
          <option value="">Mis filtros…</option>
          {guardados.map((g: any) => <option key={g.id} value={g.id}>{g.nombre}</option>)}
        </select>
        {guardadoId && (
          <button className="text-red-600 text-sm flex items-center gap-1" onClick={() => borrar.mutate()} disabled={borrar.isPending}>
            <Trash2 className="w-4 h-4" /> Borrar filtro
          </button>
        )}
        {activas.map((c, i) => (
          <span key={i} className="badge-info gap-1">
            {describir(c, campos[c.f])}
            <button aria-label={`Quitar ${describir(c, campos[c.f])}`} onClick={() => {
              const resto = filtros.condiciones.filter((x) => x !== c);
              onCambiar({ ...filtros, condiciones: resto });
            }}><X className="w-3 h-3" /></button>
          </span>
        ))}
        {activas.length > 1 && <span className="text-xs text-gray-500">{filtros.coincidir === 'todas' ? 'se cumplen todas' : 'basta con una'}</span>}
      </div>

      {abierto && (
        <div className="card space-y-3">
          <div className="flex items-center gap-2 text-sm">
            <span>Mostrar las filas que cumplan</span>
            <select className="input-field w-auto py-1" aria-label="Coincidir" value={borrador.coincidir}
              onChange={(e) => setBorrador({ ...borrador, coincidir: e.target.value as Filtros['coincidir'] })}>
              <option value="todas">todas las condiciones</option>
              <option value="alguna">alguna condición</option>
            </select>
          </div>

          {borrador.condiciones.map((c, i) => {
            const campo = campos[c.f] ?? campos[claves[0]];
            const ops = OPERADORES[campo.tipo];
            const tipoInput = campo.tipo === 'numero' ? 'number' : campo.tipo === 'fecha' ? 'date' : 'text';
            const enLista = c.op === 'en' || c.op === 'no_en';
            return (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <select className="input-field w-48" aria-label={`Campo de la condición ${i + 1}`} value={c.f}
                  onChange={(e) => { const t = campos[e.target.value].tipo; setCond(i, { f: e.target.value, op: OPERADORES[t][0], v: '', v2: undefined }); }}>
                  {claves.map((k) => <option key={k} value={k}>{campos[k].label}</option>)}
                </select>
                <select className="input-field w-44" aria-label={`Condición ${i + 1}`} value={c.op}
                  onChange={(e) => setCond(i, { op: e.target.value as Condicion['op'], v: '', v2: undefined })}>
                  {ops.map((op) => <option key={op} value={op}>{etiquetaOperador(op, campo.tipo)}</option>)}
                </select>
                {enLista && campo.opciones?.length ? (
                  <select multiple className="input-field w-56 h-24" aria-label={`Valores de la condición ${i + 1}`}
                    value={Array.isArray(c.v) ? c.v : []}
                    onChange={(e) => setCond(i, { v: [...e.target.selectedOptions].map((o) => o.value) })}>
                    {campo.opciones.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                ) : (
                  <input className="input-field w-48" type={enLista ? 'text' : tipoInput} step="any" aria-label={`Valor de la condición ${i + 1}`}
                    placeholder={enLista ? 'valores separados por coma' : ''}
                    value={Array.isArray(c.v) ? c.v.join(', ') : (c.v ?? '') as any}
                    onChange={(e) => setCond(i, { v: tipoInput === 'number' && e.target.value !== '' ? Number(e.target.value) : e.target.value })} />
                )}
                {c.op === 'entre' && (
                  <>
                    <span className="text-sm">y</span>
                    <input className="input-field w-48" type={tipoInput} step="any" aria-label={`Segundo valor de la condición ${i + 1}`}
                      value={(c.v2 ?? '') as any}
                      onChange={(e) => setCond(i, { v2: tipoInput === 'number' && e.target.value !== '' ? Number(e.target.value) : e.target.value })} />
                  </>
                )}
                <button aria-label={`Quitar la condición ${i + 1}`} className="text-red-500"
                  onClick={() => setBorrador({ ...borrador, condiciones: borrador.condiciones.filter((_, j) => j !== i) })}>
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}

          <div className="flex flex-wrap items-center gap-2">
            <button className="btn-secondary text-sm flex items-center gap-1" onClick={agregar} disabled={borrador.condiciones.length >= MAX_CONDICIONES}>
              <Plus className="w-4 h-4" /> Agregar condición
            </button>
            <button className="btn-primary text-sm" onClick={() => { onCambiar(borrador); setAbierto(false); }}>Aplicar</button>
            <button className="btn-secondary text-sm" onClick={() => { const v = { condiciones: [], coincidir: 'todas' as const }; setBorrador(v); onCambiar(v); setGuardadoId(''); }}>Limpiar</button>
            <span className="flex-1" />
            <input className="input-field w-56" placeholder="Nombre para Mis filtros" aria-label="Nombre del filtro" maxLength={60}
              value={nombre} onChange={(e) => setNombre(e.target.value)} />
            <button className="btn-secondary text-sm flex items-center gap-1" disabled={!nombre.trim() || guardar.isPending} onClick={() => guardar.mutate()}>
              <Save className="w-4 h-4" /> Guardar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
