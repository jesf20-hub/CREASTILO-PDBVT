import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Printer, Scale, Inbox, Save, ScanBarcode, Monitor } from 'lucide-react';
import toast from 'react-hot-toast';
import { pospdvApi } from '@/services/api';
import {
  EQUIPO_INICIAL, type EquipoCaja, type EstadoBascula,
  abrirCajon, esEscritorio, escucharBascula, guardarEquipo, imprimir, impresoras, leerEquipo, puertos,
} from '@/lib/hardware';
import type { Lectura } from '@/lib/bascula';

const MODOS = [
  { v: 'NO', t: 'No uso etiquetas de báscula' },
  { v: 'PESO', t: 'La etiqueta trae el peso (gramos)' },
  { v: 'PRECIO', t: 'La etiqueta trae el importe (centavos)' },
];
const BAUDIOS = [1200, 2400, 4800, 9600, 19200, 38400];
const COMANDOS = [
  { v: 'P', t: 'P (Torrey)' },
  { v: 'W', t: 'W' },
  { v: 'ENQ', t: 'ENQ' },
  { v: '', t: 'Ninguno (la báscula manda sola)' },
];

const msg = (e: any) => e?.response?.data?.message || e?.message || 'Error';

export default function EquipoCajaPage() {
  const qc = useQueryClient();
  const escritorio = esEscritorio();
  const [equipo, setEquipo] = useState<EquipoCaja>(() => leerEquipo());
  const [cambios, setCambios] = useState(false);
  const set = (p: Partial<EquipoCaja>) => { setEquipo((e) => ({ ...e, ...p })); setCambios(true); };
  const setBascula = (p: Partial<EquipoCaja['bascula']>) => { setEquipo((e) => ({ ...e, bascula: { ...e.bascula, ...p } })); setCambios(true); };

  const { data: listaImpresoras = [] } = useQuery({ queryKey: ['hw-impresoras'], queryFn: impresoras, enabled: escritorio });
  const { data: listaPuertos = [], refetch: buscarPuertos } = useQuery({ queryKey: ['hw-puertos'], queryFn: puertos, enabled: escritorio });

  // Báscula en vivo, sólo mientras se prueba.
  const [probando, setProbando] = useState(false);
  const [lectura, setLectura] = useState<Lectura | null>(null);
  const [estado, setEstado] = useState<EstadoBascula>('apagada');
  const [errorBascula, setErrorBascula] = useState('');
  useEffect(() => {
    if (!probando) return;
    setLectura(null); setErrorBascula('');
    return escucharBascula(setLectura, (s, err) => { setEstado(s); setErrorBascula(err || ''); }, 1.25);
  }, [probando]);

  const guardarLocal = () => {
    guardarEquipo(equipo);
    setCambios(false);
    if (probando) { setProbando(false); }
    toast.success('Equipo de esta caja guardado');
  };

  const pruebaImpresion = async () => {
    guardarEquipo(equipo); setCambios(false);
    const ancho = equipo.anchoMm === 58 ? 48 : 72;
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>@page{size:${equipo.anchoMm}mm auto;margin:0}body{font-family:monospace;font-size:12px;width:${ancho}mm;margin:2mm auto;text-align:center}</style></head><body><b>PRUEBA DE IMPRESIÓN</b><br>Papel de ${equipo.anchoMm} mm<br>${new Date().toLocaleString('es-MX')}<br>${'-'.repeat(equipo.anchoMm === 58 ? 32 : 42)}<br>Si lees esto completo, el ancho es correcto.</body></html>`;
    try { await imprimir(html); toast.success(escritorio ? 'Prueba enviada a la impresora' : 'Se abrió el diálogo de impresión'); } catch (e) { toast.error(msg(e)); }
  };

  const pruebaCajon = async () => {
    guardarEquipo(equipo); setCambios(false);
    try { const r = await abrirCajon(); toast.success(`Pulso enviado a ${r.impresora || 'la impresora'}`); } catch (e) { toast.error(msg(e)); }
  };

  // ---- Servidor: etiquetas de báscula y cajón al cobrar (toda la empresa) ----
  const { data: cfg } = useQuery({ queryKey: ['equipo-config'], queryFn: () => pospdvApi.equipoConfig().then((r) => r.data) });
  const [srv, setSrv] = useState({ etiquetaBasculaModo: 'NO', etiquetaBasculaPlu: 5, abrirCajonEfectivo: false });
  useEffect(() => { if (cfg) setSrv(cfg); }, [cfg]);
  const guardarSrv = useMutation({
    mutationFn: () => pospdvApi.guardarEquipoConfig(srv),
    onSuccess: () => { toast.success('Configuración de la empresa guardada'); qc.invalidateQueries({ queryKey: ['equipo-config'] }); },
    onError: (e) => toast.error(msg(e)),
  });

  const [codigoPrueba, setCodigoPrueba] = useState('');
  const [resultado, setResultado] = useState<any>(null);
  const probarEtiqueta = async (e: React.FormEvent) => {
    e.preventDefault();
    setResultado(null);
    try {
      const r = await pospdvApi.leerCodigo(codigoPrueba.trim(), { modo: srv.etiquetaBasculaModo, plu: srv.etiquetaBasculaPlu });
      setResultado(r.data);
    } catch (err) { setResultado({ error: msg(err) }); }
  };

  const etiquetaEstado: Record<EstadoBascula, string> = {
    apagada: 'Sin báscula', conectando: 'Conectando…', conectada: 'Conectada', desconectada: 'Desconectada', simulador: 'Simulador',
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Equipo de la caja</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">Impresora de tickets, cajón de dinero y báscula de esta computadora.</p>
      </div>

      {!escritorio && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200" role="status">
          <Monitor className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Estás en el navegador. Aquí el ticket se imprime con el diálogo de Windows, el cajón no se puede abrir y la báscula sólo funciona en modo simulador. Para imprimir sin diálogo, abrir el cajón y leer la báscula, usa la app de escritorio de la caja.</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Impresora y cajón */}
        <section className="card space-y-4" aria-labelledby="t-impresora">
          <h2 id="t-impresora" className="flex items-center gap-2 font-semibold"><Printer className="h-4 w-4" /> Impresora de tickets</h2>
          <label className="block text-sm">
            <span className="mb-1 block text-gray-600 dark:text-gray-300">Impresora</span>
            <select className="input-field" value={equipo.impresora} onChange={(e) => set({ impresora: e.target.value })} disabled={!escritorio}>
              <option value="">La predeterminada de Windows</option>
              {listaImpresoras.map((p) => <option key={p.nombre} value={p.nombre}>{p.descripcion}{p.predeterminada ? ' (predeterminada)' : ''}</option>)}
            </select>
          </label>
          <fieldset className="text-sm">
            <legend className="mb-1 text-gray-600 dark:text-gray-300">Ancho del papel</legend>
            <div className="flex gap-4">
              {[80, 58].map((a) => (
                <label key={a} className="flex items-center gap-2">
                  <input type="radio" name="ancho" checked={equipo.anchoMm === a} onChange={() => set({ anchoMm: a as 58 | 80 })} /> {a} mm
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={equipo.impresionAuto} onChange={(e) => set({ impresionAuto: e.target.checked })} />
            Imprimir el ticket al cobrar
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-gray-600 dark:text-gray-300">Impresora del cajón de dinero</span>
            <select className="input-field" value={equipo.impresoraCajon} onChange={(e) => set({ impresoraCajon: e.target.value })} disabled={!escritorio}>
              <option value="">La misma de los tickets</option>
              {listaImpresoras.map((p) => <option key={p.nombre} value={p.nombre}>{p.descripcion}</option>)}
            </select>
            <span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">El cajón va conectado a la impresora (cable RJ11); se abre con un pulso que ella le manda.</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={pruebaImpresion} className="btn-secondary flex items-center gap-2 text-sm"><Printer className="h-4 w-4" /> Imprimir prueba</button>
            <button type="button" onClick={pruebaCajon} className="btn-secondary flex items-center gap-2 text-sm" disabled={!escritorio}><Inbox className="h-4 w-4" /> Probar cajón</button>
          </div>
        </section>

        {/* Báscula */}
        <section className="card space-y-4" aria-labelledby="t-bascula">
          <h2 id="t-bascula" className="flex items-center gap-2 font-semibold"><Scale className="h-4 w-4" /> Báscula</h2>
          <label className="block text-sm">
            <span className="mb-1 block text-gray-600 dark:text-gray-300">Conexión</span>
            <select className="input-field" value={equipo.bascula.modo} onChange={(e) => { setBascula({ modo: e.target.value as any }); setProbando(false); }}>
              <option value="off">Sin báscula (el peso se escribe a mano)</option>
              <option value="serial" disabled={!escritorio}>Puerto serie / USB (Torrey y compatibles)</option>
              <option value="simulador">Simulador (para pruebas)</option>
            </select>
          </label>
          {equipo.bascula.modo === 'serial' && (
            <div className="grid grid-cols-3 gap-3 text-sm">
              <label className="block">
                <span className="mb-1 block text-gray-600 dark:text-gray-300">Puerto</span>
                <select className="input-field" value={equipo.bascula.puerto} onChange={(e) => setBascula({ puerto: e.target.value })} onFocus={() => buscarPuertos()}>
                  <option value="">Elige…</option>
                  {listaPuertos.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-gray-600 dark:text-gray-300">Velocidad</span>
                <select className="input-field" value={equipo.bascula.baudios} onChange={(e) => setBascula({ baudios: Number(e.target.value) })}>
                  {BAUDIOS.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-gray-600 dark:text-gray-300">Pedir peso con</span>
                <select className="input-field" value={equipo.bascula.comando} onChange={(e) => setBascula({ comando: e.target.value as any })}>
                  {COMANDOS.map((c) => <option key={c.v} value={c.v}>{c.t}</option>)}
                </select>
              </label>
            </div>
          )}
          {equipo.bascula.modo !== 'off' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 dark:border-gray-700 dark:bg-gray-800">
                <div>
                  <div className="font-mono text-3xl tabular-nums" aria-live="polite">{lectura ? `${lectura.kilos.toFixed(3)} kg` : '—'}</div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">{probando ? etiquetaEstado[estado] : 'Detenida'}{lectura ? (lectura.estable ? ' · estable' : ' · moviéndose') : ''}</div>
                </div>
                <button type="button" className="btn-secondary text-sm" onClick={() => { guardarEquipo(equipo); setCambios(false); setProbando((p) => !p); }}>
                  {probando ? 'Detener' : 'Probar báscula'}
                </button>
              </div>
              {errorBascula && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{errorBascula}</p>}
            </div>
          )}
        </section>
      </div>

      <div className="flex items-center gap-3">
        <button type="button" onClick={guardarLocal} className="btn-primary flex items-center gap-2" disabled={!cambios}><Save className="h-4 w-4" /> Guardar equipo de esta caja</button>
        <button type="button" onClick={() => { setEquipo({ ...EQUIPO_INICIAL, bascula: { ...EQUIPO_INICIAL.bascula } }); setCambios(true); }} className="btn-secondary text-sm">Valores iniciales</button>
        {cambios && <span className="text-sm text-amber-700 dark:text-amber-300">Hay cambios sin guardar</span>}
      </div>

      {/* Configuración del servidor */}
      <section className="card space-y-4" aria-labelledby="t-empresa">
        <div>
          <h2 id="t-empresa" className="flex items-center gap-2 font-semibold"><ScanBarcode className="h-4 w-4" /> Etiquetas de báscula y cajón (todas las cajas)</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">Las básculas que imprimen etiqueta ponen un código de 13 dígitos que empieza con 2: luego el PLU del producto en la báscula (su código interno en el ERP) y el peso o el importe.</p>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <label className="block text-sm md:col-span-2">
            <span className="mb-1 block text-gray-600 dark:text-gray-300">Qué trae la etiqueta</span>
            <select className="input-field" value={srv.etiquetaBasculaModo} onChange={(e) => setSrv({ ...srv, etiquetaBasculaModo: e.target.value })}>
              {MODOS.map((m) => <option key={m.v} value={m.v}>{m.t}</option>)}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-gray-600 dark:text-gray-300">Dígitos del PLU</span>
            <select className="input-field" value={srv.etiquetaBasculaPlu} onChange={(e) => setSrv({ ...srv, etiquetaBasculaPlu: Number(e.target.value) })} disabled={srv.etiquetaBasculaModo === 'NO'}>
              {[4, 5, 6].map((d) => <option key={d} value={d}>{d}: 2X {'P'.repeat(d)} {'V'.repeat(10 - d)} C</option>)}
            </select>
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={srv.abrirCajonEfectivo} onChange={(e) => setSrv({ ...srv, abrirCajonEfectivo: e.target.checked })} />
          Abrir el cajón al cobrar en efectivo
        </label>

        <form onSubmit={probarEtiqueta} className="flex flex-wrap items-end gap-2">
          <label className="block text-sm">
            <span className="mb-1 block text-gray-600 dark:text-gray-300">Probar un código</span>
            <input className="input-field w-56 font-mono" value={codigoPrueba} onChange={(e) => setCodigoPrueba(e.target.value)} placeholder="2000421012507" inputMode="numeric" />
          </label>
          <button type="submit" className="btn-secondary text-sm" disabled={!codigoPrueba.trim()}>Leer</button>
        </form>
        {resultado && (
          <div className={`rounded-lg border px-4 py-3 text-sm ${resultado.error ? 'border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200' : 'border-green-300 bg-green-50 text-green-900 dark:border-green-800 dark:bg-green-950 dark:text-green-200'}`} role="status">
            {resultado.error ? resultado.error : (
              <>
                <b>{resultado.producto.descripcionCorta}</b> ({resultado.producto.codigoInterno})
                {resultado.etiqueta
                  ? <> · etiqueta de báscula: <b>{Number(resultado.cantidad).toFixed(3)} kg</b>{resultado.etiqueta.modo === 'PRECIO' ? ` (importe $${(resultado.etiqueta.valor / 100).toFixed(2)})` : ''}</>
                  : ' · código normal de producto'}
              </>
            )}
          </div>
        )}
        <button type="button" onClick={() => guardarSrv.mutate()} className="btn-primary flex items-center gap-2" disabled={guardarSrv.isPending}><Save className="h-4 w-4" /> Guardar para todas las cajas</button>
      </section>
    </div>
  );
}
