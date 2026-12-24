import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { resurtidoApi } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { hasPermiso } from '@/components/layout/Sidebar';
import { ErrorConsulta } from '@/pages/agentes/PanelDepartamento';
import ProveedoresEditor from './ProveedoresEditor';
import { AYUDA, cantidad, CeldasMinimos, SIN_PERMISO, SOLO_SERVIDOR, type Minimos, type Proveedor } from './captura';

// Captura en tabla de lo que usan los agentes para resurtir (ADR-018).

interface Fila extends Minimos {
  productoId: number;
  codigoInterno: string;
  descripcion: string;
  unidad: string;
  existencia: number;
  proveedores: Proveedor[];
}
interface Lista { data: Fila[]; total: number; totalPages: number; soloLectura: boolean }
interface Almacen { id: number; nombre: string; sucursal: string }

const FILTROS = [
  { valor: '', texto: 'Todos' },
  { valor: 'sin-proveedor', texto: 'Sin proveedor' },
  { valor: 'sin-reorden', texto: 'Sin punto de reorden' },
] as const;

/** Ya no le falta lo que pide el filtro, aunque siga a la vista. */
const completa = (f: Fila, filtro: string) =>
  (filtro === 'sin-proveedor' && f.proveedores.length > 0) || (filtro === 'sin-reorden' && f.puntoReorden > 0);

export default function ResurtidoPage() {
  const user = useAuthStore((s) => s.user);
  const editable = hasPermiso(user, 'products.update');
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const filtro = FILTROS.find((f) => f.valor === params.get('filtro'))?.valor ?? '';
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1);

  /** Cambiar lo que se busca regresa a la primera página. */
  const cambiar = (cambios: Record<string, string>, replace = false) => {
    const nuevos = new URLSearchParams(params);
    for (const [clave, valor] of Object.entries({ page: '', ...cambios })) {
      if (valor) nuevos.set(clave, valor);
      else nuevos.delete(clave);
    }
    setParams(nuevos, { replace });
  };

  const [buscado, setBuscado] = useState(q);
  useEffect(() => {
    const espera = setTimeout(() => setBuscado(q), 300);
    return () => clearTimeout(espera);
  }, [q]);

  const almacenes = useQuery<Almacen[]>({
    queryKey: ['resurtido', 'almacenes'],
    queryFn: () => resurtidoApi.almacenes().then((r) => r.data),
  });
  const almacenId = (almacenes.data?.find((a) => a.id === Number(params.get('almacen'))) ?? almacenes.data?.[0])?.id;

  const lista = useQuery<Lista>({
    queryKey: ['resurtido', 'lista', almacenId, buscado, filtro, page],
    queryFn: () => resurtidoApi.list({
      almacenId, ...(buscado.trim() && { search: buscado.trim() }), ...(filtro && { filtro }), page, limit: 20,
    }).then((r) => r.data),
    enabled: almacenId !== undefined,
    // Sólo se vuelve a pedir cuando la persona cambia de vista: si no, los renglones se moverían solos
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnReconnect: false,
  });
  const datos = lista.data;
  const totalPaginas = Math.max(1, datos?.totalPages ?? 1);
  const hayCompletos = !!datos?.data.some((f) => completa(f, filtro));

  useEffect(() => {
    if (datos && page > totalPaginas) cambiar({ page: totalPaginas > 1 ? String(totalPaginas) : '' }, true);
  }, [datos, page, totalPaginas]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="page-title">Resurtido</h1>
        <p className="text-sm text-gray-600 dark:text-gray-300">A quién se le compra cada producto y cuándo volver a pedirlo. Se guarda al salir de cada casilla.</p>
        <p className="text-sm text-gray-600 dark:text-gray-300">{AYUDA}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Almacén"
          value={almacenId ?? ''}
          onChange={(e) => cambiar({ almacen: e.target.value })}
          className="input-field w-auto max-w-full"
        >
          {almacenes.data?.map((a) => <option key={a.id} value={a.id}>{a.nombre} ({a.sucursal})</option>)}
        </select>
        <input
          type="search"
          aria-label="Buscar producto"
          placeholder="Buscar producto o código"
          value={q}
          onChange={(e) => cambiar({ q: e.target.value }, true)}
          className="input-field min-w-0 flex-1 basis-56"
        />
        <div role="group" aria-label="Mostrar" className="flex flex-wrap gap-2">
          {FILTROS.map((f) => (
            <button
              key={f.texto}
              type="button"
              aria-pressed={filtro === f.valor}
              onClick={() => cambiar({ filtro: f.valor })}
              className={`${filtro === f.valor ? 'btn-primary' : 'btn-secondary'} text-sm`}
            >
              {f.texto}
            </button>
          ))}
        </div>
      </div>

      {!editable && <p className="card p-3 text-sm">{SIN_PERMISO}</p>}
      {editable && datos?.soloLectura && <p className="card p-3 text-sm">{SOLO_SERVIDOR} Los proveedores sí se pueden cambiar.</p>}
      {almacenes.isError && <ErrorConsulta error={almacenes.error} hayDatos={!!almacenes.data} onReintentar={() => almacenes.refetch()} />}
      {lista.isError && <ErrorConsulta error={lista.error} hayDatos={!!datos} onReintentar={() => lista.refetch()} />}
      {almacenes.data?.length === 0 && <p className="card">No hay almacenes activos donde capturar.</p>}
      {(almacenes.isPending || (almacenId !== undefined && lista.isPending)) && <p className="text-gray-500 dark:text-gray-400">Cargando…</p>}

      {datos?.data.length === 0 && (
        <p className="card">
          {buscado.trim() ? 'Ningún producto coincide con la búsqueda.' : filtro ? '¡Listo! No falta ninguno.' : 'Todavía no hay productos.'}
        </p>
      )}

      {!!datos?.data.length && (
        <div className="card px-4 py-2">
          <table className="block w-full text-sm xl:table">
            <thead className="hidden xl:table-header-group">
              <tr className="border-b text-left text-gray-500 dark:text-gray-400">
                <th className="px-3 py-2 font-medium">Producto</th>
                <th className="px-3 py-2 font-medium">Proveedores y costo sin IVA, por unidad</th>
                <th className="px-3 py-2 text-right font-medium">Existencia</th>
                <th className="px-3 py-2 font-medium">Pedir cuando baje a</th>
                <th className="px-3 py-2 font-medium">Llenar hasta</th>
              </tr>
            </thead>
            <tbody className="block xl:table-row-group">
              {datos.data.map((f) => (
                // El almacén va en la llave: lo escrito para uno no pasa a otro
                <tr key={`${almacenId}-${f.productoId}`} className="grid grid-cols-2 gap-x-3 border-b py-3 last:border-0 xl:table-row xl:py-0">
                  <td className="col-span-2 block py-1 align-top xl:table-cell xl:px-3 xl:py-3">
                    <Link to={`/products/${f.productoId}`} className="font-medium break-words hover:underline">{f.descripcion}</Link>
                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                      <span className="font-mono">{f.codigoInterno}</span> · <span title="Unidad de medida">{f.unidad}</span>
                    </span>
                  </td>
                  <td className="col-span-2 block py-1 align-top xl:table-cell xl:px-3 xl:py-3">
                    <ProveedoresEditor productoId={f.productoId} descripcion={f.descripcion} proveedores={f.proveedores} editable={editable} />
                  </td>
                  <td className="col-span-2 block py-1 align-top xl:table-cell xl:px-3 xl:py-3 xl:text-right">
                    <span aria-hidden="true" className="mr-1 text-xs text-gray-500 dark:text-gray-400 xl:hidden">Existencia:</span>
                    {cantidad(f.existencia)}
                  </td>
                  <CeldasMinimos
                    productoId={f.productoId}
                    almacenId={almacenId!}
                    valores={f}
                    editable={editable && !datos.soloLectura}
                    sufijo={`de ${f.descripcion}`}
                  />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {datos && (totalPaginas > 1 || hayCompletos) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>Página {page} de {totalPaginas}</span>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary disabled:opacity-50" disabled={page <= 1} onClick={() => cambiar({ page: page > 2 ? String(page - 1) : '' })}>
              Anterior
            </button>
            {/* Los ya completos salen del filtro y los demás se recorren: pasar de página los saltaría */}
            {hayCompletos ? (
              <button type="button" className="btn-primary" disabled={lista.isFetching} onClick={() => lista.refetch()}>Ver los que faltan</button>
            ) : (
              <button type="button" className="btn-secondary disabled:opacity-50" disabled={page >= totalPaginas} onClick={() => cambiar({ page: String(page + 1) })}>
                Siguiente
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
