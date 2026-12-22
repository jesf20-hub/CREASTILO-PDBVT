import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Users, Plus, Pencil, X, Calculator, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import { bancosApi, nominaApi, sucursalesApi } from '@/services/api';

/**
 * Nómina (ADR-013): empleados, asistencia diaria, cálculo semanal o quincenal (ISR con
 * subsidio, IMSS obrero y costo patronal) y pago en efectivo o transferencia. No timbra
 * CFDI de nómina: es el cálculo y su póliza.
 */

const dinero = (n: any) => {
  const v = Number(n) || 0;
  return (v < 0 ? '-' : '') + '$' + Math.abs(v).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
const dia = (f: any) => (f ? String(f).slice(0, 10) : '');
const hoyLocal = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const error = (e: any, def: string) => {
  const m = e?.response?.data?.message;
  toast.error(Array.isArray(m) ? m.join(', ') : m || def);
};

const ESTATUS_ASIST: [string, string, string][] = [
  ['ASISTENCIA', 'Asistió', 'bg-green-100 text-green-800'],
  ['RETARDO', 'Retardo', 'bg-yellow-100 text-yellow-800'],
  ['FALTA', 'Falta', 'bg-red-100 text-red-800'],
  ['DESCANSO', 'Descanso', 'bg-gray-100 text-gray-700'],
  ['VACACIONES', 'Vacaciones', 'bg-blue-100 text-blue-800'],
  ['INCAPACIDAD', 'Incapacidad', 'bg-purple-100 text-purple-800'],
];

type Tab = 'nominas' | 'empleados' | 'asistencia' | 'parametros';

export default function NominaPage() {
  const [tab, setTab] = useState<Tab>('nominas');
  return (
    <div className="space-y-6">
      <h1 className="page-title flex items-center gap-2"><Users className="w-6 h-6" /> Nómina</h1>
      <div className="flex gap-2 border-b">
        {([['nominas', 'Nóminas'], ['empleados', 'Empleados'], ['asistencia', 'Asistencia'], ['parametros', 'Parámetros']] as [Tab, string][]).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`px-4 py-2 text-sm -mb-px border-b-2 ${tab === k ? 'border-primary-600 text-primary-700 font-medium' : 'border-transparent text-gray-500'}`}>{l}</button>
        ))}
      </div>
      {tab === 'nominas' && <Nominas />}
      {tab === 'empleados' && <Empleados />}
      {tab === 'asistencia' && <Asistencia />}
      {tab === 'parametros' && <Parametros />}
    </div>
  );
}

// ───────────── nóminas ─────────────

function Nominas() {
  const qc = useQueryClient();
  const [abierta, setAbierta] = useState<number | null>(null);
  const [nueva, setNueva] = useState(false);
  const { data = [], isLoading } = useQuery({ queryKey: ['nominas'], queryFn: () => nominaApi.list().then((r) => r.data) });

  if (abierta) return <DetalleNomina id={abierta} onBack={() => { setAbierta(null); qc.invalidateQueries({ queryKey: ['nominas'] }); }} />;
  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button className="btn-primary flex items-center gap-2" onClick={() => setNueva(true)}><Calculator className="w-4 h-4" /> Calcular nómina</button>
      </div>
      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-3 py-2">Folio</th><th className="text-left px-3 py-2">Periodo</th><th className="text-left px-3 py-2">Tipo</th>
              <th className="text-center px-3 py-2">Empleados</th><th className="text-right px-3 py-2">Percepciones</th><th className="text-right px-3 py-2">Neto</th>
              <th className="text-right px-3 py-2">Costo patronal</th><th className="text-center px-3 py-2">Estatus</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? <tr><td colSpan={8} className="text-center py-6 text-gray-400">Cargando...</td></tr>
              : data.length === 0 ? <tr><td colSpan={8} className="text-center py-6 text-gray-400">Aún no hay nóminas</td></tr>
              : data.map((n: any) => (
                <tr key={n.id} className="hover:bg-gray-50 cursor-pointer" onClick={() => setAbierta(n.id)}>
                  <td className="px-3 py-2 font-mono">{n.folio}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{dia(n.fechaInicio)} a {dia(n.fechaFin)}</td>
                  <td className="px-3 py-2">{n.periodicidad === 'SEMANAL' ? 'Semanal' : 'Quincenal'}</td>
                  <td className="px-3 py-2 text-center">{n._count?.lineas ?? ''}</td>
                  <td className="px-3 py-2 text-right font-mono">{dinero(n.percepciones)}</td>
                  <td className="px-3 py-2 text-right font-mono">{dinero(n.neto)}</td>
                  <td className="px-3 py-2 text-right font-mono">{dinero(n.costoPatronal)}</td>
                  <td className="px-3 py-2 text-center"><EstatusNomina e={n.estatus} /></td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {nueva && <NuevaNominaModal onClose={() => setNueva(false)} onCreated={(id) => { setNueva(false); setAbierta(id); }} />}
    </div>
  );
}

function EstatusNomina({ e }: { e: string }) {
  return <span className={e === 'PAGADA' ? 'badge-success' : e === 'CANCELADA' ? 'badge-danger' : 'badge-warning'}>{e === 'BORRADOR' ? 'Borrador' : e === 'PAGADA' ? 'Pagada' : 'Cancelada'}</span>;
}

function useSucursales() {
  return useQuery({ queryKey: ['sucursales'], queryFn: () => sucursalesApi.list().then((r) => (Array.isArray(r.data) ? r.data : r.data?.data ?? [])) });
}

function NuevaNominaModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: number) => void }) {
  const { data: sucursales = [] } = useSucursales();
  const hoy = hoyLocal();
  const [f, setF] = useState({ periodicidad: 'SEMANAL', fechaInicio: '', fechaFin: hoy, sucursalId: '' as number | '' });
  // Propone el periodo: los 7 o 15 días que terminan hoy.
  useEffect(() => {
    const fin = new Date(f.fechaFin + 'T12:00:00');
    if (isNaN(fin.getTime())) return;
    fin.setDate(fin.getDate() - (f.periodicidad === 'SEMANAL' ? 6 : 14));
    setF((x) => ({ ...x, fechaInicio: fin.toISOString().slice(0, 10) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.periodicidad]);
  const m = useMutation({
    mutationFn: () => nominaApi.construir({ ...f, sucursalId: f.sucursalId === '' ? undefined : f.sucursalId }),
    onSuccess: (r) => { toast.success(`Nómina ${r.data.folio} calculada`); onCreated(r.data.id); },
    onError: (e) => error(e, 'No se pudo calcular'),
  });
  return (
    <Modal titulo="Calcular nómina" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Campo label="Periodicidad">
            <select className="input-field" value={f.periodicidad} onChange={(e) => setF({ ...f, periodicidad: e.target.value })}>
              <option value="SEMANAL">Semanal</option><option value="QUINCENAL">Quincenal</option>
            </select>
          </Campo>
          <Campo label="Sucursal">
            <select className="input-field" value={f.sucursalId} onChange={(e) => setF({ ...f, sucursalId: e.target.value ? Number(e.target.value) : '' })}>
              <option value="">Todas</option>
              {sucursales.map((s: any) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </select>
          </Campo>
          <Campo label="Del"><input type="date" className="input-field" required value={f.fechaInicio} onChange={(e) => setF({ ...f, fechaInicio: e.target.value })} /></Campo>
          <Campo label="Al"><input type="date" className="input-field" required value={f.fechaFin} onChange={(e) => setF({ ...f, fechaFin: e.target.value })} /></Campo>
        </div>
        <p className="text-xs text-gray-500">Entran los empleados activos de esa periodicidad. Los días se pagan según su fecha de ingreso o baja, menos las faltas capturadas en Asistencia.</p>
        <Botones onClose={onClose} cargando={m.isPending} texto="Calcular" />
      </form>
    </Modal>
  );
}

function DetalleNomina({ id, onBack }: { id: number; onBack: () => void }) {
  const qc = useQueryClient();
  const [pagar, setPagar] = useState(false);
  const { data: n, isLoading } = useQuery({ queryKey: ['nomina', id], queryFn: () => nominaApi.get(id).then((r) => r.data) });
  const refrescar = () => { qc.invalidateQueries({ queryKey: ['nomina', id] }); qc.invalidateQueries({ queryKey: ['nominas'] }); };
  const cancelar = useMutation({ mutationFn: () => nominaApi.cancelar(id), onSuccess: () => { toast.success('Nómina cancelada'); refrescar(); }, onError: (e) => error(e, 'No se pudo cancelar') });

  if (isLoading || !n) return <div className="card text-center py-8 text-gray-400">Cargando...</div>;
  const borrador = n.estatus === 'BORRADOR';
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-secondary" onClick={onBack}>← Nóminas</button>
        <h2 className="text-lg font-semibold">{n.folio}</h2>
        <EstatusNomina e={n.estatus} />
        <span className="text-sm text-gray-500">{n.periodicidad === 'SEMANAL' ? 'Semanal' : 'Quincenal'} · {dia(n.fechaInicio)} a {dia(n.fechaFin)}</span>
        {n.estatus === 'PAGADA' && <span className="text-sm text-gray-500">Pagada el {dia(n.fechaPago)} ({n.metodoPago === 'EFECTIVO' ? 'efectivo' : 'transferencia'})</span>}
        <div className="flex-1" />
        {borrador && <button className="btn-secondary text-red-600" onClick={() => { if (confirm(`¿Cancelar la nómina ${n.folio}?`)) cancelar.mutate(); }}>Cancelar</button>}
        {borrador && <button className="btn-primary" onClick={() => setPagar(true)}>Pagar</button>}
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[['Percepciones', n.percepciones], ['Deducciones', n.deducciones], ['Neto a pagar', n.neto], ['Costo patronal', n.costoPatronal]].map(([l, v]) => (
          <div key={l as string} className="card"><div className="text-xs text-gray-500">{l}</div><div className="text-xl font-bold font-mono">{dinero(v)}</div></div>
        ))}
      </div>
      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-3 py-2">Empleado</th><th className="text-center px-2 py-2">Días</th><th className="text-center px-2 py-2">Faltas</th>
              <th className="text-right px-2 py-2">Sueldo</th><th className="text-right px-2 py-2">Bono</th><th className="text-right px-2 py-2">ISR</th>
              <th className="text-right px-2 py-2">Subsidio</th><th className="text-right px-2 py-2">IMSS</th><th className="text-right px-2 py-2">Otras ded.</th>
              <th className="text-right px-2 py-2">Neto</th><th className="text-right px-3 py-2">Costo patr.</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {n.lineas.map((l: any) => <LineaNomina key={l.id} nominaId={id} l={l} editable={borrador} onSaved={refrescar} />)}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">ISR con la tarifa mensual equivalente y subsidio al empleo; IMSS obrero 2.375% más 0.40% sobre el excedente de 3 UMA; con salario mínimo el patrón absorbe la cuota obrera (LSS art. 36). Revisa la tarifa y los parámetros con tu contador.</p>
      {pagar && <PagarModal n={n} onClose={() => setPagar(false)} onPaid={() => { setPagar(false); refrescar(); }} />}
    </div>
  );
}

function LineaNomina({ nominaId, l, editable, onSaved }: { nominaId: number; l: any; editable: boolean; onSaved: () => void }) {
  const [bono, setBono] = useState(String(Number(l.bono)));
  const [otras, setOtras] = useState(String(Number(l.otrasDeducciones)));
  useEffect(() => { setBono(String(Number(l.bono))); setOtras(String(Number(l.otrasDeducciones))); }, [l.bono, l.otrasDeducciones]);
  const cambio = Number(bono) !== Number(l.bono) || Number(otras) !== Number(l.otrasDeducciones);
  const m = useMutation({
    mutationFn: () => nominaApi.ajustarLinea(nominaId, l.id, { bono: Number(bono) || 0, otrasDeducciones: Number(otras) || 0 }),
    onSuccess: () => { toast.success('Recalculado'); onSaved(); },
    onError: (e) => error(e, 'No se pudo ajustar'),
  });
  const num = (v: string, set: (s: string) => void) => editable
    ? <input type="number" min={0} step="0.01" className="input-field w-24 text-right py-1" value={v} onChange={(e) => set(e.target.value)} />
    : <span className="font-mono">{dinero(v)}</span>;
  return (
    <tr>
      <td className="px-3 py-2">
        <div>{l.empleado?.nombre}</div>
        <div className="text-xs text-gray-400">{l.empleado?.numero} · {dinero(l.salarioDiario)} diario</div>
      </td>
      <td className="px-2 py-2 text-center">{Number(l.diasPagados)}</td>
      <td className="px-2 py-2 text-center">{Number(l.faltas) || ''}</td>
      <td className="px-2 py-2 text-right font-mono">{dinero(l.sueldo)}</td>
      <td className="px-2 py-2 text-right">{num(bono, setBono)}</td>
      <td className="px-2 py-2 text-right font-mono">{dinero(l.isr)}</td>
      <td className="px-2 py-2 text-right font-mono">{Number(l.subsidio) ? dinero(l.subsidio) : ''}</td>
      <td className="px-2 py-2 text-right font-mono">{dinero(l.imss)}</td>
      <td className="px-2 py-2 text-right">
        <div className="flex items-center gap-1 justify-end">
          {num(otras, setOtras)}
          {editable && cambio && <button title="Guardar y recalcular" className="text-primary-700 p-1" disabled={m.isPending} onClick={() => m.mutate()}><Save className="w-4 h-4" /></button>}
        </div>
      </td>
      <td className="px-2 py-2 text-right font-mono font-semibold">{dinero(l.neto)}</td>
      <td className="px-3 py-2 text-right font-mono text-gray-500">{dinero(l.costoPatronal)}</td>
    </tr>
  );
}

function PagarModal({ n, onClose, onPaid }: { n: any; onClose: () => void; onPaid: () => void }) {
  const [f, setF] = useState({ fechaPago: hoyLocal(), metodoPago: 'EFECTIVO', cuentaBancariaId: '' as number | '' });
  const { data: cuentas = [] } = useQuery({ queryKey: ['bancos-cuentas'], queryFn: () => bancosApi.cuentas().then((r) => r.data), enabled: f.metodoPago === 'TRANSFERENCIA' });
  const m = useMutation({
    mutationFn: () => nominaApi.pagar(n.id, {
      fechaPago: f.fechaPago, metodoPago: f.metodoPago,
      cuentaBancariaId: f.metodoPago === 'TRANSFERENCIA' && f.cuentaBancariaId !== '' ? f.cuentaBancariaId : undefined,
    }),
    onSuccess: () => { toast.success('Nómina pagada'); onPaid(); },
    onError: (e) => error(e, 'No se pudo pagar'),
  });
  return (
    <Modal titulo={`Pagar ${n.folio}: ${dinero(n.neto)}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Campo label="Fecha de pago"><input type="date" className="input-field" required value={f.fechaPago} onChange={(e) => setF({ ...f, fechaPago: e.target.value })} /></Campo>
          <Campo label="Método">
            <select className="input-field" value={f.metodoPago} onChange={(e) => setF({ ...f, metodoPago: e.target.value })}>
              <option value="EFECTIVO">Efectivo</option><option value="TRANSFERENCIA">Transferencia</option>
            </select>
          </Campo>
        </div>
        {f.metodoPago === 'TRANSFERENCIA' && (
          <Campo label="Cuenta bancaria">
            <select className="input-field" value={f.cuentaBancariaId} onChange={(e) => setF({ ...f, cuentaBancariaId: e.target.value ? Number(e.target.value) : '' })}>
              <option value="">Registrar después en Bancos</option>
              {cuentas.filter((c: any) => c.activa).map((c: any) => <option key={c.id} value={c.id}>{c.nombre} · saldo {dinero(c.saldo)}</option>)}
            </select>
          </Campo>
        )}
        <p className="text-xs text-gray-500">Una vez pagada, la nómina ya no se puede modificar y la asistencia de esos días queda cerrada.</p>
        <Botones onClose={onClose} cargando={m.isPending} texto="Pagar" />
      </form>
    </Modal>
  );
}

// ───────────── empleados ─────────────

function Empleados() {
  const qc = useQueryClient();
  const [edit, setEdit] = useState<any | null>(null);
  const [search, setSearch] = useState('');
  const { data = [], isLoading } = useQuery({ queryKey: ['empleados', search], queryFn: () => nominaApi.empleados({ search: search || undefined }).then((r) => r.data) });
  const { data: sucursales = [] } = useSucursales();
  const suc = (id: number | null) => sucursales.find((s: any) => s.id === id)?.nombre ?? '';
  return (
    <div className="space-y-3">
      <div className="flex gap-3">
        <input className="input-field max-w-sm" placeholder="Buscar por nombre o número..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="flex-1" />
        <button className="btn-primary flex items-center gap-2" onClick={() => setEdit({})}><Plus className="w-4 h-4" /> Nuevo empleado</button>
      </div>
      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-3 py-2">Número</th><th className="text-left px-3 py-2">Nombre</th><th className="text-left px-3 py-2">Puesto</th>
              <th className="text-left px-3 py-2">Sucursal</th><th className="text-left px-3 py-2">Ingreso</th><th className="text-right px-3 py-2">Salario diario</th>
              <th className="text-left px-3 py-2">Pago</th><th className="text-center px-3 py-2">Estatus</th><th />
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? <tr><td colSpan={9} className="text-center py-6 text-gray-400">Cargando...</td></tr>
              : data.length === 0 ? <tr><td colSpan={9} className="text-center py-6 text-gray-400">Sin empleados</td></tr>
              : data.map((e: any) => (
                <tr key={e.id} className={e.activo ? '' : 'text-gray-400'}>
                  <td className="px-3 py-2 font-mono">{e.numero}</td>
                  <td className="px-3 py-2">{e.nombre}</td>
                  <td className="px-3 py-2">{e.puesto}</td>
                  <td className="px-3 py-2">{suc(e.sucursalId)}</td>
                  <td className="px-3 py-2">{dia(e.fechaIngreso)}</td>
                  <td className="px-3 py-2 text-right font-mono">{dinero(e.salarioDiario)}</td>
                  <td className="px-3 py-2">{e.periodicidad === 'SEMANAL' ? 'Semanal' : 'Quincenal'}</td>
                  <td className="px-3 py-2 text-center">{e.activo ? <span className="badge-success">Activo</span> : <span className="badge-gray">Baja {dia(e.fechaBaja)}</span>}</td>
                  <td className="px-3 py-2 text-right"><button className="text-gray-400 hover:text-gray-700 p-1" onClick={() => setEdit(e)}><Pencil className="w-4 h-4" /></button></td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {edit && <EmpleadoModal e={edit} sucursales={sucursales} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); qc.invalidateQueries({ queryKey: ['empleados'] }); }} />}
    </div>
  );
}

function EmpleadoModal({ e, sucursales, onClose, onSaved }: { e: any; sucursales: any[]; onClose: () => void; onSaved: () => void }) {
  const nuevo = !e.id;
  const [f, setF] = useState({
    numero: e.numero ?? '', nombre: e.nombre ?? '', rfc: e.rfc ?? '', curp: e.curp ?? '', nss: e.nss ?? '', puesto: e.puesto ?? '',
    sucursalId: (e.sucursalId ?? '') as number | '', fechaIngreso: dia(e.fechaIngreso) || hoyLocal(), fechaBaja: dia(e.fechaBaja),
    salarioDiario: e.salarioDiario != null ? String(Number(e.salarioDiario)) : '', periodicidad: e.periodicidad ?? 'SEMANAL', activo: e.activo ?? true,
  });
  const m = useMutation({
    mutationFn: () => {
      const data = {
        ...f, numero: f.numero.trim(), nombre: f.nombre.trim(), puesto: f.puesto.trim() || undefined,
        rfc: f.rfc.trim().toUpperCase(), curp: f.curp.trim().toUpperCase(), nss: f.nss.trim(),
        sucursalId: f.sucursalId === '' ? null : f.sucursalId, fechaBaja: f.fechaBaja || null, salarioDiario: Number(f.salarioDiario),
      };
      return nuevo ? nominaApi.crearEmpleado(data) : nominaApi.actualizarEmpleado(e.id, data);
    },
    onSuccess: () => { toast.success('Empleado guardado'); onSaved(); },
    onError: (err) => error(err, 'No se pudo guardar'),
  });
  const set = (k: keyof typeof f) => (ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: ev.target.value });
  return (
    <Modal titulo={nuevo ? 'Nuevo empleado' : `Editar ${e.nombre}`} onClose={onClose} ancho="max-w-2xl">
      <form onSubmit={(ev) => { ev.preventDefault(); m.mutate(); }} className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Campo label="Número *"><input className="input-field" required maxLength={20} value={f.numero} onChange={set('numero')} /></Campo>
          <div className="md:col-span-2"><Campo label="Nombre completo *"><input className="input-field" required maxLength={150} value={f.nombre} onChange={set('nombre')} /></Campo></div>
          <Campo label="RFC"><input className="input-field uppercase" maxLength={13} value={f.rfc} onChange={set('rfc')} /></Campo>
          <Campo label="CURP"><input className="input-field uppercase" maxLength={18} value={f.curp} onChange={set('curp')} /></Campo>
          <Campo label="NSS"><input className="input-field" inputMode="numeric" maxLength={11} value={f.nss} onChange={set('nss')} /></Campo>
          <Campo label="Puesto"><input className="input-field" maxLength={80} value={f.puesto} onChange={set('puesto')} /></Campo>
          <Campo label="Sucursal">
            <select className="input-field" value={f.sucursalId} onChange={(ev) => setF({ ...f, sucursalId: ev.target.value ? Number(ev.target.value) : '' })}>
              <option value="">Sin sucursal</option>
              {sucursales.map((s: any) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </select>
          </Campo>
          <Campo label="Periodicidad">
            <select className="input-field" value={f.periodicidad} onChange={set('periodicidad')}><option value="SEMANAL">Semanal</option><option value="QUINCENAL">Quincenal</option></select>
          </Campo>
          <Campo label="Salario diario *"><input className="input-field" type="number" step="0.01" min="1" required value={f.salarioDiario} onChange={set('salarioDiario')} /></Campo>
          <Campo label="Fecha de ingreso *"><input className="input-field" type="date" required value={f.fechaIngreso} onChange={set('fechaIngreso')} /></Campo>
          <Campo label="Fecha de baja"><input className="input-field" type="date" value={f.fechaBaja} onChange={set('fechaBaja')} /></Campo>
        </div>
        {!nuevo && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.activo} onChange={(ev) => setF({ ...f, activo: ev.target.checked })} /> Activo</label>}
        <Botones onClose={onClose} cargando={m.isPending} />
      </form>
    </Modal>
  );
}

// ───────────── asistencia ─────────────

function Asistencia() {
  const qc = useQueryClient();
  const [fecha, setFecha] = useState(hoyLocal());
  const [cambios, setCambios] = useState<Record<number, string>>({});
  const { data = [], isLoading } = useQuery({ queryKey: ['asistencia', fecha], queryFn: () => nominaApi.asistencia(fecha).then((r) => r.data) });
  useEffect(() => setCambios({}), [fecha]);
  const m = useMutation({
    mutationFn: () => nominaApi.marcarAsistencia(fecha, Object.entries(cambios).map(([empleadoId, estatus]) => ({ empleadoId: Number(empleadoId), estatus }))),
    onSuccess: () => { toast.success('Asistencia guardada'); setCambios({}); qc.invalidateQueries({ queryKey: ['asistencia', fecha] }); },
    onError: (e) => error(e, 'No se pudo guardar'),
  });
  const pendientes = Object.keys(cambios).length;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3 items-end">
        <Campo label="Fecha"><input type="date" className="input-field" value={fecha} onChange={(e) => e.target.value && setFecha(e.target.value)} /></Campo>
        <button className="btn-secondary" onClick={() => setCambios(Object.fromEntries(data.filter((r: any) => !r.estatus).map((r: any) => [r.empleadoId, 'ASISTENCIA'])))}>Marcar a todos los que faltan como "Asistió"</button>
        <div className="flex-1" />
        <button className="btn-primary flex items-center gap-2" disabled={!pendientes || m.isPending} onClick={() => m.mutate()}><Save className="w-4 h-4" /> Guardar{pendientes ? ` (${pendientes})` : ''}</button>
      </div>
      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <tbody className="divide-y">
            {isLoading ? <tr><td className="text-center py-6 text-gray-400">Cargando...</td></tr>
              : data.length === 0 ? <tr><td className="text-center py-6 text-gray-400">No hay empleados vigentes ese día</td></tr>
              : data.map((r: any) => {
                const actual = cambios[r.empleadoId] ?? r.estatus;
                return (
                  <tr key={r.empleadoId}>
                    <td className="px-3 py-2 w-1/3"><div>{r.nombre}</div><div className="text-xs text-gray-400">{r.numero}{r.puesto ? ` · ${r.puesto}` : ''}</div></td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        {ESTATUS_ASIST.map(([k, l, cls]) => (
                          <button key={k} onClick={() => setCambios({ ...cambios, [r.empleadoId]: k })}
                            className={`px-2 py-1 rounded text-xs border ${actual === k ? `${cls} border-transparent font-semibold` : 'border-gray-200 text-gray-500 hover:bg-gray-50'}`}>{l}</button>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">Sólo "Falta" descuenta días en la nómina. Los días que ya entraron en una nómina pagada no se pueden cambiar.</p>
    </div>
  );
}

// ───────────── parámetros ─────────────

function Parametros() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['nomina-parametros'], queryFn: () => nominaApi.parametros().then((r) => r.data) });
  const [valores, setValores] = useState<Record<string, string>>({});
  const [tarifa, setTarifa] = useState<{ limiteInferior: string; cuotaFija: string; porcentaje: string }[]>([]);
  useEffect(() => {
    if (!data) return;
    setValores(Object.fromEntries(data.parametros.map((p: any) => [p.clave, String(p.valor)])));
    setTarifa(data.tarifa.map((t: any) => ({ limiteInferior: String(t.limiteInferior), cuotaFija: String(t.cuotaFija), porcentaje: String(t.porcentaje) })));
  }, [data]);
  const listo = (msg: string) => () => { toast.success(msg); qc.invalidateQueries({ queryKey: ['nomina-parametros'] }); };
  const gp = useMutation({ mutationFn: () => nominaApi.guardarParametros(Object.fromEntries(Object.entries(valores).map(([k, v]) => [k, Number(v)]))), onSuccess: listo('Parámetros guardados'), onError: (e) => error(e, 'Error') });
  const gt = useMutation({
    mutationFn: () => nominaApi.guardarTarifa(tarifa.map((t) => ({ limiteInferior: Number(t.limiteInferior), cuotaFija: Number(t.cuotaFija), porcentaje: Number(t.porcentaje) }))),
    onSuccess: listo('Tarifa guardada'), onError: (e) => error(e, 'Error'),
  });
  if (!data) return <div className="card text-center py-8 text-gray-400">Cargando...</div>;
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <div className="card space-y-3">
        <h3 className="font-semibold">Parámetros</h3>
        {data.parametros.map((p: any) => (
          <div key={p.clave} className="flex items-center gap-3">
            <label className="flex-1 text-sm">{p.etiqueta}<div className="text-xs text-gray-400">Predeterminado {p.predeterminado}</div></label>
            <input type="number" step="any" className="input-field w-36 text-right" value={valores[p.clave] ?? ''} onChange={(e) => setValores({ ...valores, [p.clave]: e.target.value })} />
          </div>
        ))}
        <div className="flex justify-end"><button className="btn-primary" disabled={gp.isPending} onClick={() => gp.mutate()}>Guardar parámetros</button></div>
      </div>
      <div className="card space-y-3">
        <h3 className="font-semibold">Tarifa mensual de ISR (art. 96 LISR)</h3>
        <table className="w-full text-sm">
          <thead><tr><th className="text-left">Límite inferior</th><th className="text-left">Cuota fija</th><th className="text-left">% excedente</th><th /></tr></thead>
          <tbody>
            {tarifa.map((t, i) => (
              <tr key={i}>
                {(['limiteInferior', 'cuotaFija', 'porcentaje'] as const).map((k) => (
                  <td key={k} className="pr-2 py-1"><input type="number" step="any" min={0} className="input-field py-1 text-right" value={t[k]} onChange={(e) => setTarifa(tarifa.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} /></td>
                ))}
                <td><button className="text-gray-400 hover:text-red-600" onClick={() => setTarifa(tarifa.filter((_, j) => j !== i))}><X className="w-4 h-4" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex justify-between">
          <button className="btn-secondary" onClick={() => setTarifa([...tarifa, { limiteInferior: '', cuotaFija: '', porcentaje: '' }])}>Agregar renglón</button>
          <button className="btn-primary" disabled={gt.isPending || !tarifa.length} onClick={() => gt.mutate()}>Guardar tarifa</button>
        </div>
        <p className="text-xs text-gray-500">Confirma cada año la tarifa, la UMA y el salario mínimo con tu contador o con el DOF.</p>
      </div>
    </div>
  );
}

// ───────────── comunes ─────────────

function Modal({ titulo, onClose, children, ancho = 'max-w-lg' }: { titulo: string; onClose: () => void; children: React.ReactNode; ancho?: string }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 overflow-y-auto py-10">
      <div className={`bg-white dark:bg-gray-800 rounded-xl shadow-xl w-full ${ancho} p-6 mx-4`}>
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

function Botones({ onClose, cargando, texto = 'Guardar' }: { onClose: () => void; cargando: boolean; texto?: string }) {
  return (
    <div className="flex justify-end gap-2 pt-2">
      <button type="button" className="btn-secondary" onClick={onClose}>Cancelar</button>
      <button type="submit" className="btn-primary" disabled={cargando}>{cargando ? 'Guardando...' : texto}</button>
    </div>
  );
}
