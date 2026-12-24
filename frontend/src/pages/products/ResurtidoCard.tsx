import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { resurtidoApi } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { hasPermiso } from '@/components/layout/Sidebar';
import { ErrorConsulta } from '@/pages/agentes/PanelDepartamento';
import ProveedoresEditor from './ProveedoresEditor';
import { AYUDA, cantidad, CeldasMinimos, SIN_PERMISO, SOLO_SERVIDOR, type MinimosAlmacen, type Proveedor } from './captura';

/** En la ficha: a quién se le compra el producto y sus mínimos en cada almacén. */
export default function ResurtidoCard({ productoId, descripcion, unidad }: { productoId: number; descripcion: string; unidad?: string }) {
  const user = useAuthStore((s) => s.user);
  const editable = hasPermiso(user, 'products.update');
  const consulta = useQuery<{ proveedores: Proveedor[]; almacenes: MinimosAlmacen[] }>({
    queryKey: ['resurtido', 'detalle', productoId],
    queryFn: () => resurtidoApi.detalle(productoId).then((r) => r.data),
    refetchOnMount: 'always',
  });
  const datos = consulta.data;

  return (
    <section aria-labelledby="resurtido-titulo" className="card space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="resurtido-titulo" className="font-semibold">Resurtido</h2>
        <Link to="/products/resurtido" className="text-sm text-primary-600 hover:underline dark:text-primary-400">Capturar varios productos</Link>
      </div>
      <p className="text-sm text-gray-600 dark:text-gray-300">{AYUDA}</p>
      {!editable && <p className="text-sm">{SIN_PERMISO}</p>}
      {consulta.isError && <ErrorConsulta error={consulta.error} hayDatos={!!datos} onReintentar={() => consulta.refetch()} />}
      {consulta.isPending && <p className="text-sm text-gray-500 dark:text-gray-400">Cargando…</p>}
      {datos && (
        <>
          <div>
            <h3 className="mb-2 text-sm font-semibold">Proveedores y costo sin IVA por {unidad ?? 'unidad'}</h3>
            <ProveedoresEditor key={productoId} productoId={productoId} descripcion={descripcion} proveedores={datos.proveedores} editable={editable} />
          </div>
          <table className="block w-full border-t text-sm xl:table">
            <thead className="hidden xl:table-header-group">
              <tr className="border-b text-left text-gray-500 dark:text-gray-400">
                <th className="px-3 py-2 font-medium">Almacén</th>
                <th className="px-3 py-2 text-right font-medium">Existencia</th>
                <th className="px-3 py-2 font-medium">Pedir cuando baje a</th>
                <th className="px-3 py-2 font-medium">Llenar hasta</th>
              </tr>
            </thead>
            <tbody className="block xl:table-row-group">
              {datos.almacenes.map((a) => (
                <tr key={`${productoId}-${a.almacenId}`} className="grid grid-cols-2 gap-x-3 border-b py-3 last:border-0 xl:table-row xl:py-0">
                  <td className="col-span-2 block py-1 align-top xl:table-cell xl:px-3 xl:py-3">
                    <span className="font-medium">{a.nombre}</span>
                    {editable && a.soloLectura && <span className="block text-xs text-gray-500 dark:text-gray-400">{SOLO_SERVIDOR}</span>}
                  </td>
                  <td className="col-span-2 block py-1 align-top xl:table-cell xl:px-3 xl:py-3 xl:text-right">
                    <span aria-hidden="true" className="mr-1 text-xs text-gray-500 dark:text-gray-400 xl:hidden">Existencia:</span>
                    {cantidad(a.existencia)}
                  </td>
                  <CeldasMinimos
                    productoId={productoId}
                    almacenId={a.almacenId}
                    valores={a}
                    editable={editable && !a.soloLectura}
                    sufijo={`en ${a.nombre}`}
                  />
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
