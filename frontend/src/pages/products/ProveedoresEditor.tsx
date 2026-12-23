import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Plus, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { providersApi, resurtidoApi } from '@/services/api';
import { ErrorConsulta } from '@/pages/agentes/PanelDepartamento';
import { CeldaCantidad, errorDe, useActualizar, useCeldas, type Proveedor } from './captura';

const pesos = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

interface Props {
  productoId: number;
  descripcion: string;
  /** En el orden de la API: al primero es a quien se le pide. */
  proveedores: Proveedor[];
  editable: boolean;
}

export default function ProveedoresEditor({ productoId, descripcion, proveedores, editable }: Props) {
  const actualizar = useActualizar(productoId);
  const [buscando, setBuscando] = useState(false);
  const [nuevo, setNuevo] = useState<number | null>(null);
  const boton = useRef<HTMLButtonElement>(null);

  // Cada quien se queda en su renglón aunque cambie quién gana
  const orden = useRef<number[]>([]);
  const ids = proveedores.map((p) => p.proveedorId);
  orden.current = [...orden.current.filter((id) => ids.includes(id)), ...ids.filter((id) => !orden.current.includes(id))];

  const agregar = async (proveedorId: number, razonSocial: string) => {
    try {
      await resurtidoApi.guardarProveedor(productoId, proveedorId, {});
    } catch (e) {
      toast.error(errorDe(e));
      return;
    }
    setBuscando(false);
    setNuevo(proveedorId);
    await actualizar({
      proveedores: (antes) => (antes.some((p) => p.proveedorId === proveedorId)
        ? antes
        : [...antes, { proveedorId, razonSocial, preferido: false, costo: 0 }]),
    });
  };

  return (
    <div className="space-y-2">
      {!proveedores.length && <span className="badge-warning">Falta proveedor</span>}
      <ul className="space-y-2">
        {orden.current.map((id) => (
          <Liga
            key={id}
            productoId={productoId}
            descripcion={descripcion}
            proveedor={proveedores.find((p) => p.proveedorId === id)!}
            gana={id === ids[0]}
            editable={editable}
            enfocar={id === nuevo}
            onQuitado={() => boton.current?.focus()}
          />
        ))}
      </ul>
      {editable && (
        <>
          <button
            ref={boton}
            type="button"
            aria-expanded={buscando}
            aria-label={`Agregar proveedor a ${descripcion}`}
            onClick={() => setBuscando((v) => !v)}
            className="flex items-center gap-1 text-sm font-medium text-primary-600 hover:underline dark:text-primary-400"
          >
            <Plus aria-hidden="true" className="w-4 h-4" /> Agregar proveedor
          </button>
          {buscando && (
            <Buscador
              descripcion={descripcion}
              yaTiene={ids}
              onElegir={agregar}
              onCerrar={() => { setBuscando(false); boton.current?.focus(); }}
            />
          )}
        </>
      )}
    </div>
  );
}

function Liga({ productoId, descripcion, proveedor, gana, editable, enfocar, onQuitado }: {
  productoId: number;
  descripcion: string;
  proveedor: Proveedor;
  gana: boolean;
  editable: boolean;
  enfocar: boolean;
  onQuitado: () => void;
}) {
  const { proveedorId, razonSocial, preferido, costo } = proveedor;
  const actualizar = useActualizar(productoId);
  const [marca, setMarca] = useState<boolean | null>(null);
  /** Mientras se quita: un cambio que llegara después reviviría la liga. */
  const [ocupado, setOcupado] = useState(false);
  const cambiar = (dato: { costo?: number; preferido?: boolean }) => actualizar({
    proveedores: (antes) => antes.map((p) => (p.proveedorId === proveedorId ? { ...p, ...dato } : p)),
  });
  const celdas = useCeldas<'costo'>({ costo }, async (nuevos) => {
    await resurtidoApi.guardarProveedor(productoId, proveedorId, nuevos);
    await cambiar(nuevos);
  }, () => `el costo de ${razonSocial} para ${descripcion}`);

  const marcar = (valor: boolean) => {
    setMarca(valor);
    celdas.enFila(async () => {
      try {
        await resurtidoApi.guardarProveedor(productoId, proveedorId, { preferido: valor });
        await cambiar({ preferido: valor });
      } catch (e) {
        toast.error(`No se guardó «Preferido» de ${razonSocial} para ${descripcion}: ${errorDe(e)}`);
      }
      setMarca(null);
    });
  };

  const quitar = () => {
    if (!window.confirm(`¿Quitar a ${razonSocial} de ${descripcion}?`)) return;
    setOcupado(true);
    // Detrás de lo que se esté guardando: un costo que llegara después reviviría la liga
    celdas.enFila(async () => {
      try {
        await resurtidoApi.quitarProveedor(productoId, proveedorId);
        celdas.cancelar('costo');
        onQuitado();
        await actualizar({ proveedores: (antes) => antes.filter((p) => p.proveedorId !== proveedorId) });
      } catch (e) {
        toast.error(`No se pudo quitar a ${razonSocial} de ${descripcion}: ${errorDe(e)}`);
        setOcupado(false);
      }
    });
  };

  return (
    <li aria-label={razonSocial} className="flex flex-wrap items-start gap-x-3 gap-y-1">
      <div className="min-w-0 flex-1 basis-32">
        <span className="block break-words">{razonSocial}</span>
        <span className="flex flex-wrap gap-1">
          {gana && <span className="badge-success">Se le pide a este</span>}
          {!costo && <span className="badge-warning">Falta costo</span>}
          {!editable && preferido && <span className="badge-info">Preferido</span>}
        </span>
      </div>
      {editable ? (
        <>
          <div className="flex items-start gap-1">
            <span aria-hidden="true" className="py-1 text-gray-500 dark:text-gray-400">$</span>
            <div><CeldaCantidad celdas={celdas} campo="costo" etiqueta={`Costo de ${razonSocial} para ${descripcion}`} vacio="Costo" enfocar={enfocar} inactiva={ocupado} /></div>
          </div>
          <label className="flex items-center gap-1 py-1 text-sm">
            <input
              type="checkbox"
              aria-label={`Preferido: ${razonSocial} para ${descripcion}`}
              checked={marca ?? preferido}
              disabled={ocupado}
              onChange={(e) => marcar(e.target.checked)}
              className="h-4 w-4"
            />
            Preferido
          </label>
          <button
            type="button"
            aria-label={`Quitar ${razonSocial} de ${descripcion}`}
            title="Quitar"
            disabled={ocupado}
            onClick={quitar}
            className="rounded p-1.5 text-gray-500 hover:text-red-600 disabled:opacity-50 dark:text-gray-400"
          >
            <X aria-hidden="true" className="w-4 h-4" />
          </button>
        </>
      ) : (
        !!costo && <span>{pesos.format(costo)}</span>
      )}
    </li>
  );
}

function Buscador({ descripcion, yaTiene, onElegir, onCerrar }: {
  descripcion: string;
  yaTiene: number[];
  onElegir: (proveedorId: number, razonSocial: string) => Promise<void>;
  onCerrar: () => void;
}) {
  const [texto, setTexto] = useState('');
  const [agregando, setAgregando] = useState(false);
  const consulta = useQuery<{ id: number; razonSocial: string }[]>({
    queryKey: ['providers', 'resurtido', texto],
    queryFn: () => providersApi.list({ ...(texto && { search: texto }), estatus: 'ACTIVO', limit: 20 }).then((r) => r.data.data),
    staleTime: 0, // uno recién dado de alta debe salir
  });
  const opciones = consulta.data?.filter((p) => !yaTiene.includes(p.id)) ?? [];

  return (
    <div
      className="space-y-2 rounded-lg border p-2"
      onKeyDown={(e) => { if (e.key === 'Escape') onCerrar(); }}
    >
      <input
        type="search"
        autoFocus
        aria-label={`Buscar proveedor para ${descripcion}`}
        placeholder="Buscar proveedor"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        className="input-field py-1 text-sm"
      />
      {consulta.isError && <ErrorConsulta error={consulta.error} hayDatos={false} onReintentar={() => consulta.refetch()} />}
      {consulta.isPending && <p className="text-sm text-gray-500 dark:text-gray-400">Buscando…</p>}
      <ul className="max-h-48 overflow-y-auto">
        {opciones.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              disabled={agregando}
              onClick={async () => { setAgregando(true); await onElegir(p.id, p.razonSocial); setAgregando(false); }}
              className="w-full rounded px-2 py-1 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-700"
            >
              {p.razonSocial}
            </button>
          </li>
        ))}
      </ul>
      {consulta.data && !opciones.length && (
        <p className="text-sm text-gray-600 dark:text-gray-300">
          {!texto && !consulta.data.length ? 'Todavía no tienes proveedores dados de alta.' : 'No hay otro proveedor que coincida.'}{' '}
          Dalos de alta en <Link to="/providers" className="text-primary-600 underline dark:text-primary-400">Proveedores</Link>.
        </p>
      )}
    </div>
  );
}
