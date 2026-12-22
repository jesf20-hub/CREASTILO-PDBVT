import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileCode2, Play, Download, Lock, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import { contableApi } from '@/services/api';

/**
 * Contabilidad electrónica (ADR-013): genera las pólizas de los documentos del sistema,
 * define qué cuenta usa cada concepto automático y exporta los XML del Anexo 24
 * (catálogo, balanza y pólizas) para el SAT.
 */

const hoyLocal = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const error = (e: any, def: string) => {
  const m = e?.response?.data?.message;
  toast.error(Array.isArray(m) ? m.join(', ') : m || def);
};

const ORIGENES: Record<string, string> = {
  VENTA: 'Ventas', ABONO_CXC: 'Cobros a clientes', COSTO_DIA: 'Costo de venta del día', RECEPCION: 'Recepciones de compra',
  FACTURA_PROV: 'Facturas de proveedor sin recepción', PAGO_CXP: 'Pagos a proveedores', DEVOLUCION: 'Devoluciones',
  NOMINA: 'Nóminas', MOV_BANCO: 'Movimientos de banco',
};

function descargar({ nombre, contenido }: { nombre: string; contenido: string }) {
  const tipo = nombre.endsWith('.csv') ? 'text/csv;charset=utf-8' : 'application/xml;charset=utf-8';
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ContabilidadElectronicaPage() {
  return (
    <div className="space-y-6">
      <h1 className="page-title flex items-center gap-2"><FileCode2 className="w-6 h-6" /> Contabilidad electrónica</h1>
      <div className="card bg-amber-50 border border-amber-200 text-amber-900 text-sm flex gap-3">
        <AlertTriangle className="w-5 h-5 flex-shrink-0" />
        <div>
          Antes de enviar algo al SAT revisa con tu contador el código agrupador de cada cuenta (pantalla Cuentas), la cuenta de cada
          concepto automático y el RFC de la empresa (Configuración o CFDI). Los XML siguen el Anexo 24, pero no se validan aquí
          contra el esquema del SAT.
        </div>
      </div>
      <Generar />
      <Exportar />
      <Roles />
      <Cierre />
    </div>
  );
}

function Generar() {
  const qc = useQueryClient();
  const hoy = hoyLocal();
  const [desde, setDesde] = useState(hoy.slice(0, 8) + '01');
  const [hasta, setHasta] = useState(hoy);
  const m = useMutation({
    mutationFn: () => contableApi.generar(desde, hasta).then((r) => r.data),
    onSuccess: (r: any) => {
      const total = Object.values(r.creadas as Record<string, number>).reduce((s, n) => s + n, 0);
      toast.success(`${total} póliza(s) nuevas${r.anuladas ? `, ${r.anuladas} anulada(s)` : ''}${r.errores.length ? `, ${r.errores.length} con error` : ''}`);
      qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('contable') });
    },
    onError: (e) => error(e, 'No se pudieron generar'),
  });
  const r: any = m.data;
  return (
    <div className="card space-y-3">
      <h2 className="font-semibold">Generar pólizas automáticas</h2>
      <p className="text-sm text-gray-500">
        Crea una póliza por cada venta, cobro, recepción, pago, devolución, nómina y movimiento de banco del rango, más una de costo de venta por día.
        Puedes repetirlo: lo que ya tiene póliza no se duplica, y lo cancelado desde la última vez se anula.
      </p>
      <div className="flex flex-wrap gap-3 items-end">
        <label><span className="block text-sm font-medium text-gray-700 mb-1">Desde</span><input type="date" className="input-field" value={desde} onChange={(e) => setDesde(e.target.value)} /></label>
        <label><span className="block text-sm font-medium text-gray-700 mb-1">Hasta</span><input type="date" className="input-field" value={hasta} onChange={(e) => setHasta(e.target.value)} /></label>
        <button className="btn-primary flex items-center gap-2" disabled={m.isPending || !desde || !hasta} onClick={() => m.mutate()}>
          <Play className="w-4 h-4" /> {m.isPending ? 'Generando...' : 'Generar'}
        </button>
      </div>
      {r && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <table className="w-full text-sm">
            <tbody className="divide-y">
              {Object.entries(r.creadas as Record<string, number>).map(([k, n]) => (
                <tr key={k}><td className="py-1">{ORIGENES[k] || k}</td><td className="py-1 text-right font-mono">{n}</td></tr>
              ))}
              <tr className="font-medium"><td className="py-1">Anuladas (documentos cancelados)</td><td className="py-1 text-right font-mono">{r.anuladas}</td></tr>
            </tbody>
          </table>
          {r.errores.length > 0 && (
            <div className="text-sm">
              <div className="font-medium text-red-700 mb-1">No se generaron ({r.errores.length}):</div>
              <ul className="space-y-1 max-h-60 overflow-y-auto">
                {r.errores.map((e: any, i: number) => (
                  <li key={i} className="text-red-700"><span className="font-mono">{e.folio || `${e.origen}`}</span>: {e.error}</li>
                ))}
              </ul>
              <p className="text-xs text-gray-500 mt-1">Casi siempre es una cuenta automática sin asignar o un periodo cerrado.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Exportar() {
  const hoy = new Date();
  const [anio, setAnio] = useState(hoy.getFullYear());
  const [mes, setMes] = useState(hoy.getMonth() + 1);
  const [tipoEnvio, setTipoEnvio] = useState<'N' | 'C'>('N');
  const [fechaModBal, setFechaModBal] = useState('');
  const [solicitud, setSolicitud] = useState('AF');
  const [numero, setNumero] = useState('');
  const run = (fn: () => Promise<any>) => fn().then((r) => descargar(r.data)).catch((e) => error(e, 'No se pudo exportar'));
  const ultimo = new Date(anio, mes, 0).getDate();
  const desde = `${anio}-${String(mes).padStart(2, '0')}-01`;
  const hasta = `${anio}-${String(mes).padStart(2, '0')}-${ultimo}`;
  return (
    <div className="card space-y-4">
      <h2 className="font-semibold">Archivos para el SAT</h2>
      <div className="flex flex-wrap gap-3 items-end">
        <label><span className="block text-sm font-medium text-gray-700 mb-1">Año</span><input type="number" min={2000} max={2100} className="input-field w-28" value={anio} onChange={(e) => setAnio(Number(e.target.value))} /></label>
        <label><span className="block text-sm font-medium text-gray-700 mb-1">Mes</span>
          <select className="input-field" value={mes} onChange={(e) => setMes(Number(e.target.value))}>
            {['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'].map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
          </select>
        </label>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="border rounded-lg p-3 space-y-2">
          <div className="font-medium">Catálogo de cuentas</div>
          <p className="text-xs text-gray-500">Se envía al inicio y cada vez que cambia el catálogo.</p>
          <button className="btn-secondary flex items-center gap-2" onClick={() => run(() => contableApi.satCatalogo(anio, mes))}><Download className="w-4 h-4" /> XML del catálogo</button>
        </div>
        <div className="border rounded-lg p-3 space-y-2">
          <div className="font-medium">Balanza de comprobación</div>
          <select className="input-field" value={tipoEnvio} onChange={(e) => setTipoEnvio(e.target.value as 'N' | 'C')}>
            <option value="N">Normal</option><option value="C">Complementaria</option>
          </select>
          {tipoEnvio === 'C' && <input type="date" className="input-field" value={fechaModBal} onChange={(e) => setFechaModBal(e.target.value)} title="Fecha de la última modificación" />}
          <button className="btn-secondary flex items-center gap-2" disabled={tipoEnvio === 'C' && !fechaModBal} onClick={() => run(() => contableApi.satBalanza(anio, mes, tipoEnvio, fechaModBal))}><Download className="w-4 h-4" /> XML de la balanza</button>
        </div>
        <div className="border rounded-lg p-3 space-y-2">
          <div className="font-medium">Pólizas del periodo</div>
          <p className="text-xs text-gray-500">Sólo cuando el SAT las solicita.</p>
          <select className="input-field" value={solicitud} onChange={(e) => setSolicitud(e.target.value)}>
            <option value="AF">AF · Acto de fiscalización</option><option value="FC">FC · Fiscalización compulsa</option>
            <option value="DE">DE · Devolución</option><option value="CO">CO · Compensación</option>
          </select>
          <input className="input-field" maxLength={20} placeholder={solicitud === 'AF' || solicitud === 'FC' ? 'Número de orden (ABC1234567/12)' : 'Número de trámite (AB123456789012)'} value={numero} onChange={(e) => setNumero(e.target.value.toUpperCase())} />
          <button className="btn-secondary flex items-center gap-2" disabled={!numero} onClick={() => run(() => contableApi.satPolizas(anio, mes, solicitud, numero))}><Download className="w-4 h-4" /> XML de pólizas</button>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <button className="btn-secondary flex items-center gap-2" onClick={() => run(() => contableApi.polizasCsv(desde, hasta))}><Download className="w-4 h-4" /> Pólizas del mes en CSV (Excel)</button>
        <span className="text-xs text-gray-500">Para revisar o llevar a otro sistema contable.</span>
      </div>
    </div>
  );
}

function Roles() {
  const qc = useQueryClient();
  const { data: roles = [] } = useQuery({ queryKey: ['contable-roles'], queryFn: () => contableApi.roles().then((r) => r.data) });
  const { data: cuentas = [] } = useQuery({
    queryKey: ['contable-cuentas-detalle'],
    queryFn: () => contableApi.cuentas().then((r) => (r.data as any[]).filter((c) => c.esDetalle)),
  });
  const m = useMutation({
    mutationFn: ({ rol, cuentaId }: { rol: string; cuentaId: number }) => contableApi.asignarRol(rol, cuentaId),
    onSuccess: () => { toast.success('Cuenta asignada'); qc.invalidateQueries({ queryKey: ['contable-roles'] }); },
    onError: (e) => error(e, 'No se pudo asignar'),
  });
  return (
    <div className="card space-y-3">
      <h2 className="font-semibold">Cuentas automáticas</h2>
      <p className="text-sm text-gray-500">Qué cuenta usa cada concepto al generar las pólizas. Un cambio aplica a las pólizas que se generen después; las ya hechas no se modifican.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <tbody className="divide-y">
            {roles.map((r: any) => (
              <tr key={r.rol}>
                <td className="py-2 pr-3">{r.descripcion}<div className="text-xs text-gray-400 font-mono">{r.rol}</div></td>
                <td className="py-2 w-1/2">
                  <select className={`input-field ${r.cuenta ? '' : 'border-red-400'}`} value={r.cuenta?.id ?? ''} onChange={(e) => e.target.value && m.mutate({ rol: r.rol, cuentaId: Number(e.target.value) })}>
                    <option value="">Sin asignar</option>
                    {cuentas.map((c: any) => <option key={c.id} value={c.id}>{c.codigo} · {c.nombre}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Cierre() {
  const qc = useQueryClient();
  const [anio, setAnio] = useState(new Date().getFullYear() - 1);
  const m = useMutation({
    mutationFn: () => contableApi.cierreEjercicio(anio),
    onSuccess: (r: any) => {
      toast.success(`Póliza de cierre ${r.data?.poliza?.folio ?? ''} creada; resultado del ejercicio $${Number(r.data?.utilidad ?? 0).toFixed(2)}`);
      qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('contable') });
    },
    onError: (e) => error(e, 'No se pudo cerrar el ejercicio'),
  });
  return (
    <div className="card space-y-3">
      <h2 className="font-semibold flex items-center gap-2"><Lock className="w-4 h-4" /> Cierre del ejercicio</h2>
      <p className="text-sm text-gray-500">Lleva los saldos de ingresos, costos y gastos del año a "Resultado del ejercicio" con una póliza al 31 de diciembre. Hazlo después de generar todas las pólizas del año.</p>
      <div className="flex gap-3 items-end">
        <label><span className="block text-sm font-medium text-gray-700 mb-1">Ejercicio</span><input type="number" min={2000} max={2100} className="input-field w-28" value={anio} onChange={(e) => setAnio(Number(e.target.value))} /></label>
        <button className="btn-secondary" disabled={m.isPending} onClick={() => { if (confirm(`¿Cerrar el ejercicio ${anio}?`)) m.mutate(); }}>Cerrar ejercicio</button>
      </div>
    </div>
  );
}
