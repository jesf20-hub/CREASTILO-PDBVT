import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { productsApi } from '@/services/api';
import { ArrowLeft, Package } from 'lucide-react';
import PaqueteCard from './PaqueteCard';
import ResurtidoCard from './ResurtidoCard';

export default function ProductDetailPage() {
  const { id } = useParams();
  const { data: product, isLoading } = useQuery({
    queryKey: ['product', id],
    queryFn: () => productsApi.get(Number(id)).then((r) => r.data),
    enabled: !!id,
  });

  if (isLoading) return <div className="flex justify-center py-20"><div className="animate-spin w-8 h-8 border-4 border-primary-600 border-t-transparent rounded-full" /></div>;
  if (!product) return <div className="text-center py-20 text-gray-400">Producto no encontrado</div>;

  return (
    <div className="space-y-6">
      <Link to="/products" className="flex items-center gap-2 text-gray-500 hover:text-primary-600">
        <ArrowLeft className="w-4 h-4" /> Volver al catálogo
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 card space-y-6">
          <div className="flex justify-between items-start">
            <div>
              <h1 className="text-2xl font-bold">{product.descripcionCorta}</h1>
              <p className="text-gray-500 mt-1">{product.descripcionLarga}</p>
            </div>
            <span className={product.estatus === 'ACTIVO' ? 'badge-success' : 'badge-gray'}>{product.estatus}</span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            <div><label className="text-xs text-gray-500">Código Interno</label><p className="font-mono">{product.codigoInterno}</p></div>
            <div><label className="text-xs text-gray-500">Código Barras</label><p className="font-mono">{product.codigoBarras || '-'}</p></div>
            <div><label className="text-xs text-gray-500">Categoría</label><p>{product.categoria?.nombre}</p></div>
            <div><label className="text-xs text-gray-500">Marca</label><p>{product.marca?.nombre || '-'}</p></div>
            <div><label className="text-xs text-gray-500">Unidad Medida</label><p>{product.unidadMedida?.nombre}</p></div>
            <div><label className="text-xs text-gray-500">IVA</label><p>{product.iva}%</p></div>
          </div>

          <div className="border-t pt-4">
            <h3 className="font-semibold mb-3">Precios</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-3 bg-gray-50 dark:bg-gray-700 rounded-lg"><label className="text-xs text-gray-500">Compra</label><p className="text-lg font-bold">${Number(product.precioCompra).toFixed(2)}</p></div>
              <div className="p-3 bg-green-50 dark:bg-green-900/30 rounded-lg"><label className="text-xs text-gray-500">Menudeo</label><p className="text-lg font-bold text-green-700">${Number(product.precioMenudeo).toFixed(2)}</p></div>
              <div className="p-3 bg-blue-50 dark:bg-blue-900/30 rounded-lg"><label className="text-xs text-gray-500">Mayoreo</label><p className="text-lg font-bold text-blue-700">${Number(product.precioMayoreo || 0).toFixed(2)}</p></div>
              <div className="p-3 bg-purple-50 dark:bg-purple-900/30 rounded-lg"><label className="text-xs text-gray-500">Distribuidor</label><p className="text-lg font-bold text-purple-700">${Number(product.precioDistribuidor || 0).toFixed(2)}</p></div>
            </div>
          </div>

          <PaqueteCard productoId={product.id} precioPaquete={Number(product.precioMenudeo)} />
        </div>

        <div className="space-y-6">
          <div className="card">
            <h3 className="font-semibold mb-3">Inventario por Almacén</h3>
            {product.inventario?.length > 0 ? (
              <div className="space-y-3">
                {product.inventario.map((inv: any) => (
                  <div key={inv.id} className="p-3 bg-gray-50 dark:bg-gray-700 rounded-lg">
                    <p className="text-sm font-medium">{inv.almacen?.nombre}</p>
                    <div className="flex justify-between mt-1">
                      <span className="text-sm text-gray-500">Actual: <strong>{Number(inv.existenciaActual).toFixed(0)}</strong></span>
                      <span className="text-sm text-gray-500">Mín: {Number(inv.existenciaMinima).toFixed(0)}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : <p className="text-gray-400 text-sm">Sin existencias</p>}
          </div>

          <div className="card">
            <h3 className="font-semibold mb-3">Lotes Vigentes</h3>
            {product.lotes?.length > 0 ? (
              <div className="space-y-2">
                {product.lotes.map((lote: any) => (
                  <div key={lote.id} className="text-sm p-2 bg-gray-50 dark:bg-gray-700 rounded flex justify-between">
                    <span className="font-mono">{lote.numeroLote}</span>
                    <span>{Number(lote.cantidadActual).toFixed(0)} uds</span>
                    {lote.fechaCaducidad && <span className={new Date(lote.fechaCaducidad) < new Date() ? 'text-red-600' : 'text-gray-500'}>{new Date(lote.fechaCaducidad).toLocaleDateString()}</span>}
                  </div>
                ))}
              </div>
            ) : <p className="text-gray-400 text-sm">Sin lotes</p>}
          </div>
        </div>
      </div>

      {/* Un paquete no tiene existencia propia: se resurten sus componentes (ADR-018) */}
      {!product.esCompuesto && (
        <ResurtidoCard key={product.id} productoId={product.id} descripcion={product.descripcionCorta} unidad={product.unidadMedida?.nombre} />
      )}
    </div>
  );
}
