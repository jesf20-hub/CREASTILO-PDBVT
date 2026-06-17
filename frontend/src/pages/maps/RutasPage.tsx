import { useState, useEffect, useRef, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { clientsApi, pedidosApi } from '@/services/api';
import { MapPin, Navigation, Truck, User, Phone, Mail, Building2, Search, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';

interface ClienteMapa {
  id: number;
  codigo: string;
  razonSocial?: string;
  nombreComercial?: string;
  direccion?: string;
  ciudad?: string;
  latitud: number;
  longitud: number;
  contactoTelefono?: string;
  contactoEmail?: string;
  ruta?: string;
  diaVisita?: string;
}

interface PedidoRuta {
  id: number;
  folio: string;
  clienteId: number;
  clienteNombre: string;
  estatus: string;
  total: number;
  latitud?: number;
  longitud?: number;
}

interface Vendedor {
  id: number;
  nombre: string;
  apellidos: string;
}

const LEAFLET_CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
const LEAFLET_JS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';

let leafletLib: any = null;

function loadLeaflet(): Promise<any> {
  if (leafletLib) return Promise.resolve(leafletLib);
  if ((window as any).L) {
    leafletLib = (window as any).L;
    return Promise.resolve(leafletLib);
  }
  return new Promise((resolve, reject) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = LEAFLET_CSS;
    document.head.appendChild(css);
    const script = document.createElement('script');
    script.src = LEAFLET_JS;
    script.onload = () => {
      leafletLib = (window as any).L;
      resolve(leafletLib);
    };
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

export default function RutasPage() {
  const [selectedCliente, setSelectedCliente] = useState<ClienteMapa | null>(null);
  const [search, setSearch] = useState('');
  const [mapReady, setMapReady] = useState(false);
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const markersLayerRef = useRef<any>(null);

  const { data: clientsRaw, isLoading: clientsLoading } = useQuery({
    queryKey: ['clients-map'],
    queryFn: () => clientsApi.list({ limit: 500 }).then((r) => r.data),
  });

  const clientes: ClienteMapa[] = useMemo(() => {
    const raw = (clientsRaw as any)?.data || clientsRaw || [];
    const arr = Array.isArray(raw) ? raw : [];
    return arr
      .filter((c: any) => c.latitud && c.longitud)
      .map((c: any) => ({
        id: c.id,
        codigo: c.codigo,
        razonSocial: c.razonSocial,
        nombreComercial: c.nombreComercial,
        direccion: c.direccion,
        ciudad: c.ciudad,
        latitud: Number(c.latitud),
        longitud: Number(c.longitud),
        contactoTelefono: c.contactoTelefono,
        contactoEmail: c.contactoEmail,
        ruta: c.ruta,
        diaVisita: c.diaVisita,
      }));
  }, [clientsRaw]);

  const [vendedorId, setVendedorId] = useState<number | ''>('');

  const { data: pedidosRaw } = useQuery({
    queryKey: ['pedidos-ruta', vendedorId],
    queryFn: () => pedidosApi.ruta(Number(vendedorId)).then((r) => r.data),
    enabled: !!vendedorId,
  });

  const pedidosRuta: PedidoRuta[] = useMemo(() => {
    const raw = (pedidosRaw as any)?.data || pedidosRaw || [];
    return Array.isArray(raw) ? raw : [];
  }, [pedidosRaw]);

  useEffect(() => {
    loadLeaflet().then(() => setMapReady(true)).catch(() => toast.error('No se pudo cargar el mapa'));
  }, []);

  useEffect(() => {
    if (!mapReady || !mapRef.current || mapInstanceRef.current) return;
    const L = leafletLib;
    mapInstanceRef.current = L.map(mapRef.current).setView([23.6345, -102.5528], 5);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(mapInstanceRef.current);
    markersLayerRef.current = L.layerGroup().addTo(mapInstanceRef.current!);
    setTimeout(() => mapInstanceRef.current?.invalidateSize(), 200);

    return () => {
      mapInstanceRef.current?.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
    };
  }, [mapReady]);

  useEffect(() => {
    if (!mapInstanceRef.current || !markersLayerRef.current || !leafletLib) return;
    const L = leafletLib;
    markersLayerRef.current.clearLayers();
    const bounds: any[] = [];

    const filtered = search
      ? clientes.filter((c) =>
          (c.razonSocial || '').toLowerCase().includes(search.toLowerCase()) ||
          (c.nombreComercial || '').toLowerCase().includes(search.toLowerCase()) ||
          (c.codigo || '').toLowerCase().includes(search.toLowerCase()) ||
          (c.ciudad || '').toLowerCase().includes(search.toLowerCase())
        )
      : clientes;

    filtered.forEach((c) => {
      const marker = L.marker([c.latitud, c.longitud])
        .bindPopup(`<b>${c.nombreComercial || c.razonSocial || c.codigo}</b><br>${c.direccion || ''}<br>${c.ciudad || ''}`);
      marker.on('click', () => setSelectedCliente(c));
      marker.addTo(markersLayerRef.current!);
      bounds.push([c.latitud, c.longitud]);
    });

    if (pedidosRuta.length > 0) {
      const routeCoords: [number, number][] = pedidosRuta
        .filter((p) => p.latitud && p.longitud)
        .map((p) => [Number(p.latitud), Number(p.longitud)] as [number, number]);

      routeCoords.forEach((coord) => {
        const pedido = pedidosRuta.find((p) => Number(p.latitud) === coord[0] && Number(p.longitud) === coord[1]);
        if (pedido) {
          const marker = L.marker(coord, {
            icon: L.icon({
              iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
              iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
              shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
              iconSize: [25, 41],
              iconAnchor: [12, 41],
              popupAnchor: [1, -34],
            }),
          })
            .bindPopup(`<b>Pedido ${pedido.folio}</b><br>${pedido.clienteNombre}<br>Total: $${pedido.total.toLocaleString()}<br>Estatus: ${pedido.estatus}`);
          marker.addTo(markersLayerRef.current!);
        }
      });

      if (routeCoords.length > 1) {
        const polyline = L.polyline(routeCoords, {
          color: '#2563eb',
          weight: 3,
          opacity: 0.7,
          dashArray: '10, 10',
        }).addTo(markersLayerRef.current!);
        bounds.push(...routeCoords);
      }
    }

    if (bounds.length > 0) {
      mapInstanceRef.current.fitBounds(bounds, { padding: [40, 40] });
    }

    return () => {
      markersLayerRef.current?.clearLayers();
    };
  }, [clientes, search, pedidosRuta]);

  const rutasUnicas = useMemo(() => {
    const set = new Set(clientes.map((c) => c.ruta).filter(Boolean));
    return Array.from(set);
  }, [clientes]);

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center flex-wrap gap-3">
        <h1 className="page-title flex items-center gap-2">
          <Navigation className="w-6 h-6 text-primary-600" />
          Rutas de Reparto
        </h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 h-[calc(100vh-200px)] min-h-[600px]">
        <div className="lg:col-span-1 card overflow-y-auto space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Buscar cliente..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field pl-9"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">Vendedor (para ruta)</label>
            <select
              className="input-field text-sm"
              value={vendedorId}
              onChange={(e) => setVendedorId(e.target.value ? Number(e.target.value) : '')}
            >
              <option value="">Seleccionar vendedor...</option>
              <option value="1">Vendedor 1</option>
              <option value="2">Vendedor 2</option>
              <option value="3">Vendedor 3</option>
            </select>
          </div>

          {rutasUnicas.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Rutas</h3>
              <div className="space-y-1">
                {rutasUnicas.map((ruta) => (
                  <button
                    key={ruta}
                    onClick={() => setSearch(ruta || '')}
                    className="w-full text-left px-3 py-1.5 rounded text-sm hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors flex items-center gap-2"
                  >
                    <Truck className="w-3.5 h-3.5 text-blue-500" />
                    {ruta}
                  </button>
                ))}
              </div>
            </div>
          )}

          {pedidosRuta.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">
                Pedidos en Ruta ({pedidosRuta.length})
              </h3>
              <div className="space-y-2">
                {pedidosRuta.map((p) => (
                  <div key={p.id} className="p-2 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 text-sm">
                    <p className="font-medium text-blue-700 dark:text-blue-300">{p.folio}</p>
                    <p className="text-gray-600 dark:text-gray-400 text-xs">{p.clienteNombre}</p>
                    <p className="text-xs font-mono text-gray-500">${p.total.toLocaleString()}</p>
                    <span className={`badge text-xs mt-1 ${p.estatus === 'ENTREGADO' ? 'badge-success' : p.estatus === 'EN_RUTA' ? 'badge-info' : 'badge-warning'}`}>
                      {p.estatus}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {clientsLoading ? (
            <div className="text-center py-8 text-gray-400"><Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" /> Cargando...</div>
          ) : (
            <div>
              <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">
                Clientes ({clientes.length})
              </h3>
              <div className="space-y-1 max-h-80 overflow-y-auto">
                {(search ? clientes.filter((c) =>
                  (c.razonSocial || '').toLowerCase().includes(search.toLowerCase()) ||
                  (c.nombreComercial || '').toLowerCase().includes(search.toLowerCase()) ||
                  (c.codigo || '').toLowerCase().includes(search.toLowerCase()) ||
                  (c.ciudad || '').toLowerCase().includes(search.toLowerCase())
                ) : clientes).slice(0, 50).map((c) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      setSelectedCliente(c);
                      if (mapInstanceRef.current) {
                        mapInstanceRef.current.setView([c.latitud, c.longitud], 15);
                      }
                    }}
                    className={`w-full text-left px-3 py-2 rounded text-sm hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors ${
                      selectedCliente?.id === c.id ? 'bg-primary-50 dark:bg-primary-900/20 border-l-2 border-primary-500' : ''
                    }`}
                  >
                    <p className="font-medium truncate">{c.nombreComercial || c.razonSocial || c.codigo}</p>
                    {c.ciudad && <p className="text-xs text-gray-400 truncate">{c.ciudad}</p>}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-3 flex flex-col gap-4">
          <div ref={mapRef} className="flex-1 rounded-xl border border-gray-200 dark:border-gray-700 min-h-[400px]" style={{ zIndex: 1 }} />

          {selectedCliente && (
            <div className="card flex-shrink-0">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-primary-100 dark:bg-primary-900/30 rounded-full flex items-center justify-center">
                    <Building2 className="w-5 h-5 text-primary-600" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-gray-900 dark:text-gray-100">
                      {selectedCliente.nombreComercial || selectedCliente.razonSocial || selectedCliente.codigo}
                    </h3>
                    <p className="text-xs text-gray-500">{selectedCliente.codigo}</p>
                  </div>
                </div>
                <button onClick={() => setSelectedCliente(null)} className="text-gray-400 hover:text-gray-600 text-sm">Cerrar</button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
                {selectedCliente.direccion && (
                  <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
                    <MapPin className="w-4 h-4 text-gray-400 flex-shrink-0" />
                    <span>{selectedCliente.direccion}</span>
                    {selectedCliente.ciudad && <span>, {selectedCliente.ciudad}</span>}
                  </div>
                )}
                {selectedCliente.contactoTelefono && (
                  <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
                    <Phone className="w-4 h-4 text-gray-400 flex-shrink-0" />
                    <span>{selectedCliente.contactoTelefono}</span>
                  </div>
                )}
                {selectedCliente.contactoEmail && (
                  <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
                    <Mail className="w-4 h-4 text-gray-400 flex-shrink-0" />
                    <span>{selectedCliente.contactoEmail}</span>
                  </div>
                )}
                {selectedCliente.ruta && (
                  <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
                    <Truck className="w-4 h-4 text-blue-500 flex-shrink-0" />
                    <span>Ruta: {selectedCliente.ruta}</span>
                    {selectedCliente.diaVisita && <span>({selectedCliente.diaVisita})</span>}
                  </div>
                )}
              </div>
              <div className="flex gap-3 mt-3 text-xs text-gray-400">
                <span>Lat: {selectedCliente.latitud.toFixed(6)}</span>
                <span>Lng: {selectedCliente.longitud.toFixed(6)}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {!mapReady && (
        <div className="text-center py-12 text-gray-400">
          <Loader2 className="w-8 h-8 animate-spin mx-auto mb-3" />
          Cargando mapa...
        </div>
      )}
    </div>
  );
}
