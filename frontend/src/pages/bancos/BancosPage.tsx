import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Landmark, Plus, Pencil, X, Upload, Link2, Unlink, Trash2, Wand2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { bancosApi, contableApi } from '@/services/api';

/**
 * Bancos (ADR-013): cuentas, libro de movimientos, lo que falta registrar (tarjeta,
 * transferencia) y la conciliación contra el estado de cuenta en CSV.
 */

const dinero = (n: number | string | null | undefined) => {
  const v = Number(n) || 0;
  return (v < 0 ? '-' : '') + '$' + Math.abs(v).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
const dia = (f: any) => (f ? String(f).slice(0, 10) : '');
const hoyLocal = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const error = (e: any, def: string) => {
  const m = e?.response?.data?.message;
  toast.error(Array.isArray(m) ? m.join(', ') : m || def);
};

const ORIGEN: Record<string, string> = { VENTA_PAGO: 'Venta', ABONO_CXC: 'Cobro', PAGO_CXP: 'Pago a proveedor', NOMINA: 'Nómina' };

type Tab = 'movimientos' | 'pendientes' | 'conciliacion';

function useCuentasDetalle(enabled = true) {
  return useQuery({
    queryKey: ['contable-cuentas-detalle'],
    queryFn: () => contableApi.cuentas().then((r) => (r.data as any[]).filter((c) => c.esDetalle)),
    enabled,
  });
}

function SelectCuentaContable({ value, onChange, required }: { value: number | ''; onChange: (v: number | '') => void; required?: boolean }) {
  const { data = [] } = useCuentasDetalle();
  return (
    <select className="input-field" value={value} required={required} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : '')}>
      <option value="">{required ? 'Seleccionar cuenta...' : 'Sin cuenta contable (usa la de Bancos)'}</option>
      {data.map((c: any) => <option key={c.id} value={c.id}>{c.codigo} · {c.nombre}</option>)}
    </select>
  );
}

export default function BancosPage() {
  const qc = useQueryClient();
  const [cuentaId, setCuentaId] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>('movimientos');
  const [editCuenta, setEditCuenta] = useState<any | null>(null);

  const { data: cuentas = [], isLoading } = useQuery({ queryKey: ['bancos-cuentas'], queryFn: () => bancosApi.cuentas().then((r) => r.data) });
  const activa = cuentas.find((c: any) => c.id === cuentaId) ?? cuentas.find((c: any) => c.activa) ?? null;
  const refrescar = () => qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('bancos') });

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title flex items-center gap-2"><Landmark className="w-6 h-6" /> Bancos</h1>
        <button className="btn-primary flex items-center gap-2" onClick={() => setEditCuenta({})}><Plus className="w-4 h-4" /> Nueva cuenta</button>
      </div>

      {isLoading ? (
        <div className="card text-center py-8 text-gray-400">Cargando...</div>
      ) : cuentas.length === 0 ? (
        <div className="card text-center py-10 text-gray-400">Aún no hay cuentas bancarias. Da de alta la primera.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {cuentas.map((c: any) => (
            <button
              key={c.id}
              onClick={() => setCuentaId(c.id)}
              className={`card text-left transition ${activa?.id === c.id ? 'ring-2 ring-primary-500' : ''} ${c.activa ? '' : 'opacity-60'}`}
            >
              <div className="flex justify-between items-start">
                <div>
                  <div className="font-semibold">{c.nombre}</div>
                  <div className="text-xs text-gray-500">
                    {c.banco || 'Banco'}{c.ultimos4 ? ` · ****${c.ultimos4}` : ''}{c.activa ? '' : ' · inactiva'}
                  </div>
                  <div className="text-xs text-gray-400">{c.cuentaContable ? `${c.cuentaContable.codigo} ${c.cuentaContable.nombre}` : 'Cuenta contable: Bancos'}</div>
                </div>
                <span onClick={(e) => { e.stopPropagation(); setEditCuenta(c); }} className="text-gray-400 hover:text-gray-700 p-1" title="Editar"><Pencil className="w-4 h-4" /></span>
              </div>
              <div className="mt-3 text-2xl font-bold font-mono">{dinero(c.saldo)}</div>
              {c.lineasSinConciliar > 0 && <div className="text-xs text-amber-600 mt-1">{c.lineasSinConciliar} línea(s) del estado sin conciliar</div>}
            </button>
          ))}
        </div>
      )}

      {activa && (
        <>
          <div className="flex gap-2 border-b">
            {([['movimientos', 'Movimientos'], ['pendientes', 'Por registrar'], ['conciliacion', 'Conciliación']] as [Tab, string][]).map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)} className={`px-4 py-2 text-sm -mb-px border-b-2 ${tab === k ? 'border-primary-600 text-primary-700 font-medium' : 'border-transparent text-gray-500'}`}>{l}</button>
            ))}
          </div>
          {tab === 'movimientos' && <Movimientos cuenta={activa} onCambio={refrescar} />}
          {tab === 'pendientes' && <Pendientes cuentas={cuentas.filter((c: any) => c.activa)} cuentaDefault={activa.id} onCambio={refrescar} />}
          {tab === 'conciliacion' && <Conciliacion cuenta={activa} onCambio={refrescar} />}
        </>
      )}

      {editCuenta && <CuentaModal cuenta={editCuenta} onClose={() => setEditCuenta(null)} onSaved={(id) => { setEditCuenta(null); setCuentaId(id); refrescar(); }} />}
    </div>
  );
}

function CuentaModal({ cuenta, onClose, onSaved }: { cuenta: any; onClose: () => void; onSaved: (id: number) => void }) {
  const nueva = !cuenta.id;
  const [f, setF] = useState({
    nombre: cuenta.nombre ?? '',
    banco: cuenta.banco ?? '',
    ultimos4: cuenta.ultimos4 ?? '',
    saldoInicial: cuenta.saldoInicial != null ? String(Number(cuenta.saldoInicial)) : '0',
    fechaInicial: dia(cuenta.fechaInicial) || hoyLocal(),
    cuentaContableId: (cuenta.cuentaContableId ?? '') as number | '',
    activa: cuenta.activa ?? true,
  });
  const m = useMutation({
    mutationFn: () => {
      const data = {
        nombre: f.nombre.trim(), banco: f.banco.trim() || undefined, ultimos4: f.ultimos4.trim(),
        saldoInicial: Number(f.saldoInicial) || 0, fechaInicial: f.fechaInicial,
        cuentaContableId: f.cuentaContableId === '' ? null : f.cuentaContableId, activa: f.activa,
      };
      return nueva ? bancosApi.crearCuenta(data) : bancosApi.actualizarCuenta(cuenta.id, data);
    },
    onSuccess: (r) => { toast.success('Cuenta guardada'); onSaved(r.data.id); },
    onError: (e) => error(e, 'No se pudo guardar'),
  });
  return (
    <Modal titulo={nueva ? 'Nueva cuenta bancaria' : 'Editar cuenta bancaria'} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
        <Campo label="Nombre *"><input className="input-field" required maxLength={100} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} placeholder="BBVA cheques" /></Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo label="Banco"><input className="input-field" maxLength={60} value={f.banco} onChange={(e) => setF({ ...f, banco: e.target.value })} /></Campo>
          <Campo label="Últimos 4 dígitos"><input className="input-field" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} value={f.ultimos4} onChange={(e) => setF({ ...f, ultimos4: e.target.value.replace(/\D/g, '') })} placeholder="1234" /></Campo>
          <Campo label="Saldo inicial"><input className="input-field" type="number" step="0.01" value={f.saldoInicial} onChange={(e) => setF({ ...f, saldoInicial: e.target.value })} /></Campo>
          <Campo label="Al día"><input className="input-field" type="date" required value={f.fechaInicial} onChange={(e) => setF({ ...f, fechaInicial: e.target.value })} /></Campo>
        </div>
        <Campo label="Cuenta contable"><SelectCuentaContable value={f.cuentaContableId} onChange={(v) => setF({ ...f, cuentaContableId: v })} /></Campo>
        <p className="text-xs text-gray-500">Por seguridad sólo se guardan los últimos 4 dígitos, nunca la cuenta o CLABE completa.</p>
        {!nueva && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.activa} onChange={(e) => setF({ ...f, activa: e.target.checked })} /> Activa</label>}
        <Botones onClose={onClose} cargando={m.isPending} />
      </form>
    </Modal>
  );
}

function Movimientos({ cuenta, onCambio }: { cuenta: any; onCambio: () => void }) {
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [manual, setManual] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ['bancos-movs', cuenta.id, desde, hasta],
    queryFn: () => bancosApi.movimientos(cuenta.id, { desde: desde || undefined, hasta: hasta || undefined, estatus: 'TODOS' }).then((r) => r.data),
  });
  const cancelar = useMutation({
    mutationFn: (id: number) => bancosApi.cancelarMovimiento(id),
    onSuccess: () => { toast.success('Movimiento cancelado'); onCambio(); },
    onError: (e) => error(e, 'No se pudo cancelar'),
  });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3 items-end">
        <Campo label="Desde"><input type="date" className="input-field" value={desde} onChange={(e) => setDesde(e.target.value)} /></Campo>
        <Campo label="Hasta"><input type="date" className="input-field" value={hasta} onChange={(e) => setHasta(e.target.value)} /></Campo>
        <div className="flex-1" />
        <button className="btn-secondary flex items-center gap-2" onClick={() => setManual(true)}><Plus className="w-4 h-4" /> Movimiento manual</button>
      </div>
      {data && (
        <div className="text-sm text-gray-600">
          Del {data.desde} al {data.hasta}: saldo inicial <b>{dinero(data.saldoInicial)}</b>, saldo final <b>{dinero(data.saldoFinal)}</b>
        </div>
      )}
      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-3 py-2">Fecha</th><th className="text-left px-3 py-2">Descripción</th>
              <th className="text-right px-3 py-2">Depósito</th><th className="text-right px-3 py-2">Retiro</th>
              <th className="text-right px-3 py-2">Saldo</th><th className="text-center px-3 py-2">Conciliado</th><th />
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? <tr><td colSpan={7} className="text-center py-6 text-gray-400">Cargando...</td></tr>
              : !data?.movimientos?.length ? <tr><td colSpan={7} className="text-center py-6 text-gray-400">Sin movimientos en el rango</td></tr>
              : data.movimientos.map((m: any) => (
                <tr key={m.id} className={m.estatus === 'CANCELADO' ? 'text-gray-400 line-through' : ''}>
                  <td className="px-3 py-2 whitespace-nowrap">{dia(m.fecha)}</td>
                  <td className="px-3 py-2">
                    <div>{m.descripcion}</div>
                    <div className="text-xs text-gray-400">
                      {m.referencia ? `Ref. ${m.referencia} · ` : ''}
                      {m.origenes?.length ? `${m.origenes.length} documento(s)` : m.cuentaContable ? `Contra ${m.cuentaContable.codigo} ${m.cuentaContable.nombre}` : ''}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right font-mono">{m.tipo === 'DEPOSITO' ? dinero(m.monto) : ''}</td>
                  <td className="px-3 py-2 text-right font-mono">{m.tipo === 'RETIRO' ? dinero(m.monto) : ''}</td>
                  <td className="px-3 py-2 text-right font-mono">{m.saldo != null ? dinero(m.saldo) : ''}</td>
                  <td className="px-3 py-2 text-center">{m.linea ? <span className="badge-success">Sí</span> : ''}</td>
                  <td className="px-3 py-2 text-right">
                    {m.estatus === 'ACTIVO' && !m.origenes?.some((o: any) => o.origenTipo === 'NOMINA') && (
                      <button className="text-xs text-red-600 hover:text-red-800" onClick={() => {
                        const extra = m.origenes?.length ? '\nLos documentos volverán a "Por registrar".' : '';
                        if (confirm(`¿Cancelar "${m.descripcion}" por ${dinero(m.monto)}?${extra}`)) cancelar.mutate(m.id);
                      }}>Cancelar</button>
                    )}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {manual && <MovimientoManualModal cuenta={cuenta} onClose={() => setManual(false)} onSaved={() => { setManual(false); onCambio(); }} />}
    </div>
  );
}

function MovimientoManualModal({ cuenta, onClose, onSaved }: { cuenta: any; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ fecha: hoyLocal(), tipo: 'RETIRO', monto: '', descripcion: '', referencia: '', cuentaContableId: '' as number | '' });
  const m = useMutation({
    mutationFn: () => bancosApi.movimientoManual({
      cuentaBancariaId: cuenta.id, fecha: f.fecha, tipo: f.tipo, monto: Number(f.monto),
      descripcion: f.descripcion.trim(), referencia: f.referencia.trim() || undefined, cuentaContableId: f.cuentaContableId,
    }),
    onSuccess: () => { toast.success('Movimiento registrado'); onSaved(); },
    onError: (e) => error(e, 'No se pudo registrar'),
  });
  return (
    <Modal titulo={`Movimiento manual · ${cuenta.nombre}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (!f.cuentaContableId) return toast.error('Elige la cuenta contra la que va'); m.mutate(); }} className="space-y-3">
        <div className="grid grid-cols-3 gap-3">
          <Campo label="Fecha"><input type="date" className="input-field" required value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} /></Campo>
          <Campo label="Tipo"><select className="input-field" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}><option value="DEPOSITO">Depósito</option><option value="RETIRO">Retiro</option></select></Campo>
          <Campo label="Monto"><input type="number" step="0.01" min="0.01" className="input-field" required value={f.monto} onChange={(e) => setF({ ...f, monto: e.target.value })} /></Campo>
        </div>
        <Campo label="Descripción *"><input className="input-field" required maxLength={255} value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.target.value })} placeholder="Comisión por manejo de cuenta" /></Campo>
        <Campo label="Referencia"><input className="input-field" maxLength={100} value={f.referencia} onChange={(e) => setF({ ...f, referencia: e.target.value })} /></Campo>
        <Campo label="Contra la cuenta contable *"><SelectCuentaContable required value={f.cuentaContableId} onChange={(v) => setF({ ...f, cuentaContableId: v })} /></Campo>
        <p className="text-xs text-gray-500">Para comisiones, intereses, retiros del dueño, etc. Los cobros y pagos de documentos se llevan desde "Por registrar".</p>
        <Botones onClose={onClose} cargando={m.isPending} />
      </form>
    </Modal>
  );
}

function Pendientes({ cuentas, cuentaDefault, onCambio }: { cuentas: any[]; cuentaDefault: number; onCambio: () => void }) {
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [destino, setDestino] = useState<number>(cuentaDefault);
  const [agrupar, setAgrupar] = useState(true);
  const [referencia, setReferencia] = useState('');
  const { data = [], isLoading } = useQuery({
    queryKey: ['bancos-pendientes', desde, hasta],
    queryFn: () => bancosApi.pendientes({ desde: desde || undefined, hasta: hasta || undefined }).then((r) => r.data),
  });
  const clave = (p: any) => `${p.origenTipo}:${p.origenId}`;
  const elegidos = data.filter((p: any) => sel.has(clave(p)));
  const neto = elegidos.reduce((s: number, p: any) => s + (p.tipo === 'DEPOSITO' ? 1 : -1) * Number(p.monto), 0);
  const registrar = useMutation({
    mutationFn: () => bancosApi.registrarPendientes({
      cuentaBancariaId: destino, agrupar, referencia: referencia.trim() || undefined,
      items: elegidos.map((p: any) => ({ origenTipo: p.origenTipo, origenId: p.origenId })),
    }),
    onSuccess: (r: any) => {
      const n = Array.isArray(r.data) ? r.data.length : r.data?.movimientos?.length ?? 1;
      toast.success(`Registrado (${n} movimiento${n === 1 ? '' : 's'})`);
      setSel(new Set()); setReferencia(''); onCambio();
    },
    onError: (e) => error(e, 'No se pudo registrar'),
  });
  const todos = data.length > 0 && elegidos.length === data.length;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3 items-end">
        <Campo label="Desde"><input type="date" className="input-field" value={desde} onChange={(e) => setDesde(e.target.value)} /></Campo>
        <Campo label="Hasta"><input type="date" className="input-field" value={hasta} onChange={(e) => setHasta(e.target.value)} /></Campo>
        <p className="text-xs text-gray-500 flex-1">Ventas, cobros, pagos y nóminas con tarjeta o transferencia que aún no están en ninguna cuenta (últimos 60 días si no eliges fechas).</p>
      </div>
      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="px-3 py-2 w-8"><input type="checkbox" checked={todos} onChange={() => setSel(todos ? new Set() : new Set(data.map(clave)))} /></th>
              <th className="text-left px-3 py-2">Fecha</th><th className="text-left px-3 py-2">Origen</th><th className="text-left px-3 py-2">Descripción</th>
              <th className="text-left px-3 py-2">Método</th><th className="text-right px-3 py-2">Entra</th><th className="text-right px-3 py-2">Sale</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? <tr><td colSpan={7} className="text-center py-6 text-gray-400">Cargando...</td></tr>
              : data.length === 0 ? <tr><td colSpan={7} className="text-center py-6 text-gray-400">Nada pendiente de registrar</td></tr>
              : data.map((p: any) => (
                <tr key={clave(p)} className={sel.has(clave(p)) ? 'bg-primary-50' : ''}>
                  <td className="px-3 py-2"><input type="checkbox" checked={sel.has(clave(p))} onChange={() => { const s = new Set(sel); s.has(clave(p)) ? s.delete(clave(p)) : s.add(clave(p)); setSel(s); }} /></td>
                  <td className="px-3 py-2 whitespace-nowrap">{p.fecha}</td>
                  <td className="px-3 py-2">{ORIGEN[p.origenTipo] || p.origenTipo}</td>
                  <td className="px-3 py-2">{p.descripcion}{p.referencia ? <span className="text-xs text-gray-400"> · Ref. {p.referencia}</span> : ''}</td>
                  <td className="px-3 py-2">{p.metodo}</td>
                  <td className="px-3 py-2 text-right font-mono">{p.tipo === 'DEPOSITO' ? dinero(p.monto) : ''}</td>
                  <td className="px-3 py-2 text-right font-mono">{p.tipo === 'RETIRO' ? dinero(p.monto) : ''}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {elegidos.length > 0 && (
        <div className="card flex flex-wrap gap-3 items-end">
          <div className="text-sm"><b>{elegidos.length}</b> seleccionado(s), neto <b className="font-mono">{dinero(neto)}</b></div>
          <Campo label="Llevar a la cuenta">
            <select className="input-field" value={destino} onChange={(e) => setDestino(Number(e.target.value))}>
              {cuentas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </Campo>
          <Campo label="Referencia"><input className="input-field" maxLength={100} value={referencia} onChange={(e) => setReferencia(e.target.value)} /></Campo>
          <label className="flex items-center gap-2 text-sm pb-2"><input type="checkbox" checked={agrupar} onChange={(e) => setAgrupar(e.target.checked)} /> Un solo movimiento (ej. depósito de la terminal)</label>
          <button className="btn-primary" disabled={registrar.isPending} onClick={() => registrar.mutate()}>{registrar.isPending ? 'Registrando...' : 'Registrar en banco'}</button>
        </div>
      )}
    </div>
  );
}

function Conciliacion({ cuenta, onCambio }: { cuenta: any; onCambio: () => void }) {
  const qc = useQueryClient();
  const [dias, setDias] = useState(3);
  const [lineaSel, setLineaSel] = useState<number | null>(null);
  const [desdeLinea, setDesdeLinea] = useState<any | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ['bancos-conc', cuenta.id], queryFn: () => bancosApi.conciliacion(cuenta.id).then((r) => r.data) });
  const listo = (msg: string) => () => { toast.success(msg); setLineaSel(null); onCambio(); qc.invalidateQueries({ queryKey: ['bancos-conc', cuenta.id] }); };

  const importar = useMutation({
    mutationFn: (csv: string) => bancosApi.importarEstado(cuenta.id, csv),
    onSuccess: (r: any) => listo(`Importadas ${r.data.importadas}; repetidas ${r.data.repetidas}; renglones ignorados ${r.data.saltadas ?? 0}`)(),
    onError: (e) => error(e, 'No se pudo leer el archivo'),
  });
  const auto = useMutation({
    mutationFn: () => bancosApi.conciliarAuto(cuenta.id, dias),
    onSuccess: (r: any) => listo(`Conciliadas ${r.data.conciliadas}; quedan ${r.data.pendientes}`)(),
    onError: (e) => error(e, 'No se pudo conciliar'),
  });
  const conciliar = useMutation({ mutationFn: (movId: number) => bancosApi.conciliar(lineaSel!, movId), onSuccess: listo('Conciliado'), onError: (e) => error(e, 'No se pudo conciliar') });
  const desconciliar = useMutation({ mutationFn: (id: number) => bancosApi.desconciliar(id), onSuccess: listo('Se deshizo la conciliación'), onError: (e) => error(e, 'Error') });
  const borrar = useMutation({ mutationFn: (id: number) => bancosApi.borrarLinea(id), onSuccess: listo('Línea borrada'), onError: (e) => error(e, 'Error') });

  const linea = useMemo(() => data?.lineasSinConciliar?.find((l: any) => l.id === lineaSel), [data, lineaSel]);
  const firmado = (m: any) => (m.tipo === 'DEPOSITO' ? 1 : -1) * Number(m.monto);

  const leerArchivo = (file?: File) => {
    if (!file) return;
    if (file.size > 2_000_000) return toast.error('El archivo pesa más de 2 MB');
    const r = new FileReader();
    r.onload = () => importar.mutate(String(r.result || ''));
    r.readAsText(file, 'utf-8');
  };

  if (isLoading || !data) return <div className="card text-center py-8 text-gray-400">Cargando...</div>;
  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap gap-4 items-end">
        <label className="btn-secondary flex items-center gap-2 cursor-pointer">
          <Upload className="w-4 h-4" /> {importar.isPending ? 'Importando...' : 'Importar estado de cuenta (CSV)'}
          <input type="file" accept=".csv,text/csv,text/plain" className="hidden" onChange={(e) => { leerArchivo(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        <Campo label="Tolerancia (días)"><input type="number" min={0} max={15} className="input-field w-24" value={dias} onChange={(e) => setDias(Math.max(0, Math.min(15, Number(e.target.value) || 0)))} /></Campo>
        <button className="btn-primary flex items-center gap-2" disabled={auto.isPending} onClick={() => auto.mutate()}><Wand2 className="w-4 h-4" /> Conciliar automático</button>
        <div className="text-sm text-gray-600 ml-auto text-right">
          <div>Saldo en libros: <b className="font-mono">{dinero(data.saldoLibros)}</b></div>
          <div className="text-xs">Estado sin conciliar {dinero(data.sumaLineasSinConciliar)} · libros sin conciliar {dinero(data.sumaMovimientosSinConciliar)}</div>
        </div>
      </div>
      <p className="text-xs text-gray-500">El CSV necesita columnas de fecha, descripción y monto (o cargo/abono). Si importas el mismo archivo otra vez, las líneas repetidas no se duplican.</p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card p-0 overflow-x-auto">
          <div className="px-3 py-2 font-medium border-b bg-gray-50">Estado de cuenta sin conciliar ({data.lineasSinConciliar.length})</div>
          <table className="w-full text-sm">
            <tbody className="divide-y">
              {data.lineasSinConciliar.length === 0 ? <tr><td className="text-center py-6 text-gray-400">Todo conciliado</td></tr>
                : data.lineasSinConciliar.map((l: any) => (
                  <tr key={l.id} className={`cursor-pointer ${lineaSel === l.id ? 'bg-primary-50' : 'hover:bg-gray-50'}`} onClick={() => setLineaSel(lineaSel === l.id ? null : l.id)}>
                    <td className="px-3 py-2 whitespace-nowrap">{dia(l.fecha)}</td>
                    <td className="px-3 py-2">{l.descripcion}{l.referencia ? <span className="text-xs text-gray-400"> · {l.referencia}</span> : ''}</td>
                    <td className={`px-3 py-2 text-right font-mono ${Number(l.monto) < 0 ? 'text-red-600' : ''}`}>{dinero(l.monto)}</td>
                    <td className="px-2 py-2 whitespace-nowrap text-right">
                      <button title="Crear movimiento con esta línea" className="text-gray-400 hover:text-primary-700 p-1" onClick={(e) => { e.stopPropagation(); setDesdeLinea(l); }}><Plus className="w-4 h-4" /></button>
                      <button title="Borrar línea" className="text-gray-400 hover:text-red-600 p-1" onClick={(e) => { e.stopPropagation(); if (confirm('¿Borrar esta línea del estado de cuenta?')) borrar.mutate(l.id); }}><Trash2 className="w-4 h-4" /></button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <div className="card p-0 overflow-x-auto">
          <div className="px-3 py-2 font-medium border-b bg-gray-50">
            Libros sin conciliar ({data.movimientosSinConciliar.length}){linea ? <span className="text-xs text-primary-700"> · elige el movimiento para la línea de {dinero(linea.monto)}</span> : ''}
          </div>
          <table className="w-full text-sm">
            <tbody className="divide-y">
              {data.movimientosSinConciliar.length === 0 ? <tr><td className="text-center py-6 text-gray-400">Sin movimientos pendientes</td></tr>
                : data.movimientosSinConciliar.map((m: any) => {
                  const igual = linea && Math.abs(firmado(m) - Number(linea.monto)) < 0.005;
                  return (
                    <tr key={m.id} className={igual ? 'bg-green-50' : ''}>
                      <td className="px-3 py-2 whitespace-nowrap">{dia(m.fecha)}</td>
                      <td className="px-3 py-2">{m.descripcion}</td>
                      <td className={`px-3 py-2 text-right font-mono ${firmado(m) < 0 ? 'text-red-600' : ''}`}>{dinero(firmado(m))}</td>
                      <td className="px-2 py-2 text-right">
                        {linea && (
                          <button className="text-xs text-primary-700 hover:underline flex items-center gap-1" disabled={!igual} title={igual ? 'Conciliar' : 'El monto no coincide'} onClick={() => conciliar.mutate(m.id)}>
                            <Link2 className="w-4 h-4" /> {igual ? 'Conciliar' : ''}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>

      {data.conciliadas?.length > 0 && (
        <div className="card p-0 overflow-x-auto">
          <div className="px-3 py-2 font-medium border-b bg-gray-50">Conciliadas recientemente</div>
          <table className="w-full text-sm">
            <tbody className="divide-y">
              {data.conciliadas.map((l: any) => (
                <tr key={l.id}>
                  <td className="px-3 py-2 whitespace-nowrap">{dia(l.fecha)}</td>
                  <td className="px-3 py-2">{l.descripcion}<div className="text-xs text-gray-400">↔ {dia(l.movimiento?.fecha)} {l.movimiento?.descripcion}</div></td>
                  <td className="px-3 py-2 text-right font-mono">{dinero(l.monto)}</td>
                  <td className="px-2 py-2 text-right"><button className="text-gray-400 hover:text-red-600 p-1" title="Deshacer" onClick={() => desconciliar.mutate(l.id)}><Unlink className="w-4 h-4" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {desdeLinea && <DesdeLineaModal linea={desdeLinea} onClose={() => setDesdeLinea(null)} onSaved={() => { setDesdeLinea(null); listo('Movimiento creado y conciliado')(); }} />}
    </div>
  );
}

function DesdeLineaModal({ linea, onClose, onSaved }: { linea: any; onClose: () => void; onSaved: () => void }) {
  const [cuentaContableId, setCta] = useState<number | ''>('');
  const [descripcion, setDescripcion] = useState(linea.descripcion || '');
  const m = useMutation({
    mutationFn: () => bancosApi.movimientoDesdeLinea(linea.id, { cuentaContableId, descripcion: descripcion.trim() || undefined }),
    onSuccess: onSaved,
    onError: (e) => error(e, 'No se pudo crear'),
  });
  return (
    <Modal titulo={`Movimiento desde el estado: ${dinero(linea.monto)}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (!cuentaContableId) return toast.error('Elige la cuenta'); m.mutate(); }} className="space-y-3">
        <p className="text-sm text-gray-600">Para lo que el banco cargó o abonó y no está en libros (comisiones, intereses, IVA de comisiones).</p>
        <Campo label="Descripción"><input className="input-field" maxLength={255} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} /></Campo>
        <Campo label="Contra la cuenta contable *"><SelectCuentaContable required value={cuentaContableId} onChange={setCta} /></Campo>
        <Botones onClose={onClose} cargando={m.isPending} />
      </form>
    </Modal>
  );
}

function Modal({ titulo, onClose, children }: { titulo: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 overflow-y-auto py-10">
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-xl w-full max-w-lg p-6 mx-4">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-lg font-semibold">{titulo}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{label}</span>
      {children}
    </label>
  );
}

function Botones({ onClose, cargando }: { onClose: () => void; cargando: boolean }) {
  return (
    <div className="flex justify-end gap-2 pt-2">
      <button type="button" className="btn-secondary" onClick={onClose}>Cancelar</button>
      <button type="submit" className="btn-primary" disabled={cargando}>{cargando ? 'Guardando...' : 'Guardar'}</button>
    </div>
  );
}
