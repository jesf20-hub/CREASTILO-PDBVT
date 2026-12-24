import React, { useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from '@/components/layout/Layout';
import LoginPage from '@/pages/auth/LoginPage';
import { useNotifications } from '@/hooks/useNotifications';
import { useRealtimeNotifications } from '@/hooks/useRealtimeNotifications';
import { useThemeStore } from '@/stores/themeStore';

// Inicio muestra el tablero a quien tiene dashboard.read y manda a los demás a su pantalla.
const Inicio = React.lazy(() => import('@/pages/dashboard/Inicio'));
const ProductsPage = React.lazy(() => import('@/pages/products/ProductsPage'));
const ProductDetailPage = React.lazy(() => import('@/pages/products/ProductDetailPage'));
const CategoriesPage = React.lazy(() => import('@/pages/products/CategoriesPage'));
const BrandsPage = React.lazy(() => import('@/pages/catalog/BrandsPage'));
const UnitsPage = React.lazy(() => import('@/pages/catalog/UnitsPage'));
const MetodosPagoPage = React.lazy(() => import('@/pages/catalog/MetodosPagoPage'));
const SucursalesPage = React.lazy(() => import('@/pages/catalog/SucursalesPage'));
const InventoryPage = React.lazy(() => import('@/pages/inventory/InventoryPage'));
const MovementsPage = React.lazy(() => import('@/pages/inventory/MovementsPage'));
const SalesPage = React.lazy(() => import('@/pages/sales/SalesPage'));
const RemisionesPage = React.lazy(() => import('@/pages/sales/RemisionesPage'));
const FacturasPage = React.lazy(() => import('@/pages/sales/FacturasPage'));
const PurchaseOrdersPage = React.lazy(() => import('@/pages/purchases/PurchaseOrdersPage'));
const PurchaseReceivePage = React.lazy(() => import('@/pages/purchases/PurchaseReceivePage'));
const RequisitionsPage = React.lazy(() => import('@/pages/purchases/RequisitionsPage'));
const ClientsPage = React.lazy(() => import('@/pages/clients/ClientsPage'));
const ProvidersPage = React.lazy(() => import('@/pages/providers/ProvidersPage'));
const AccountsReceivablePage = React.lazy(() => import('@/pages/accounts-receivable/AccountsReceivablePage'));
const AgingPage = React.lazy(() => import('@/pages/accounts-receivable/AgingPage'));
const AccountsPayablePage = React.lazy(() => import('@/pages/accounts-payable/AccountsPayablePage'));
const WarehousesPage = React.lazy(() => import('@/pages/warehouses/WarehousesPage'));
const ReportsPage = React.lazy(() => import('@/pages/reports/ReportsPage'));
const ReportesFinancieros = React.lazy(() => import('@/pages/reports/ReportesFinancieros'));
const AuditPage = React.lazy(() => import('@/pages/audit/AuditPage'));
const AutorizacionesPage = React.lazy(() => import('@/pages/audit/AutorizacionesPage'));
const RepartoPage = React.lazy(() => import('@/pages/reparto/RepartoPage'));
const VisitasPage = React.lazy(() => import('@/pages/visitas/VisitasPage'));
const MermasPage = React.lazy(() => import('@/pages/inventory/MermasPage'));
const TransformacionesPage = React.lazy(() => import('@/pages/inventory/TransformacionesPage'));
const MotivosPage = React.lazy(() => import('@/pages/catalog/MotivosPage'));
const UsersPage = React.lazy(() => import('@/pages/users/UsersPage'));
const CfdiPage = React.lazy(() => import('@/pages/cfdi/CfdiPage'));
const CommissionsPage = React.lazy(() => import('@/pages/commissions/CommissionsPage'));
const PromotionsPage = React.lazy(() => import('@/pages/promotions/PromotionsPage'));
const CortePage = React.lazy(() => import('@/pages/cortes/CortePage'));
const LotesPage = React.lazy(() => import('@/pages/inventory/LotesPage'));
const TraspasosPage = React.lazy(() => import('@/pages/inventory/TraspasosPage'));
const RolesPage = React.lazy(() => import('@/pages/roles/RolesPage'));
const ConfiguracionPage = React.lazy(() => import('@/pages/configuracion/ConfiguracionPage'));
const SincronizacionPage = React.lazy(() => import('@/pages/configuracion/SincronizacionPage'));
const CotizacionesPage = React.lazy(() => import('@/pages/cotizaciones/CotizacionesPage'));
const DevolucionesPage = React.lazy(() => import('@/pages/devoluciones/DevolucionesPage'));
const BackupPage = React.lazy(() => import('@/pages/backup/BackupPage'));
const ClientDetailPage = React.lazy(() => import('@/pages/clients/ClientDetailPage'));
const EstadoCuentaPage = React.lazy(() => import('@/pages/clients/EstadoCuentaPage'));
const CrmPage = React.lazy(() => import('@/pages/CRM/CrmPage'));
const ActividadesPage = React.lazy(() => import('@/pages/CRM/ActividadesPage'));
const RecordatoriosPage = React.lazy(() => import('@/pages/CRM/RecordatoriosPage'));
const PresupuestosPage = React.lazy(() => import('@/pages/Presupuestos/PresupuestosPage'));
const OrdenesEcommercePage = React.lazy(() => import('@/pages/Ecommerce/OrdenesEcommercePage'));
const ExecutiveDashboard = React.lazy(() => import('@/pages/dashboard/ExecutiveDashboard'));
const CartaPortePage = React.lazy(() => import('@/pages/CartaPorte/CartaPortePage'));
const CajasPage = React.lazy(() => import('@/pages/cajas/CajasPage'));
const EquipoCajaPage = React.lazy(() => import('@/pages/cajas/EquipoCajaPage'));
const ResurtidoPage = React.lazy(() => import('@/pages/products/ResurtidoPage'));
const EtiquetasAnaquelPage = React.lazy(() => import('@/pages/products/EtiquetasAnaquelPage'));
const SeguridadPage = React.lazy(() => import('@/pages/seguridad/SeguridadPage'));
const CuentasPage = React.lazy(() => import('@/pages/Contable/CuentasPage'));
const PolizasPage = React.lazy(() => import('@/pages/Contable/PolizasPage'));
const BalanzaPage = React.lazy(() => import('@/pages/Contable/BalanzaPage'));
// Fase 3 (finanzas): ADR-013
const ContabilidadElectronicaPage = React.lazy(() => import('@/pages/Contable/ContabilidadElectronicaPage'));
const BancosPage = React.lazy(() => import('@/pages/bancos/BancosPage'));
const NominaPage = React.lazy(() => import('@/pages/nomina/NominaPage'));
// Fase 4: ADR-014
const ListasPreciosPage = React.lazy(() => import('@/pages/precios/ListasPreciosPage'));
const ProfilePage = React.lazy(() => import('@/pages/profile/ProfilePage'));
const PredictiveDashboard = React.lazy(() => import('@/pages/dashboard/PredictiveDashboard'));
const TenantsPage = React.lazy(() => import('@/pages/admin/TenantsPage'));
const EmailPage = React.lazy(() => import('@/pages/admin/EmailPage'));
const PreciosMasivosPage = React.lazy(() => import('@/pages/products/PreciosMasivos'));
const WorkflowPage = React.lazy(() => import('@/pages/workflow/WorkflowPage'));
const OcrPage = React.lazy(() => import('@/pages/providers/OcrPage'));
const PedidosPage = React.lazy(() => import('@/pages/pedidos/PedidosPage'));
const RutasPage = React.lazy(() => import('@/pages/maps/RutasPage'));
const AgentesPage = React.lazy(() => import('@/pages/agentes/AgentesPage'));
const LandingPage = React.lazy(() => import('@/pages/Ecommerce/LandingPage'));

function ThemeInit() {
  const dark = useThemeStore((s) => s.dark);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);
  return null;
}

export default function App() {
  useNotifications();
  useRealtimeNotifications();
  return (
    <>
      <ThemeInit />
      <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/tienda" element={<LandingPage />} />
      <Route element={<Layout />}>
        <Route path="/" element={<Inicio />} />
        <Route path="/products" element={<ProductsPage />} />
        <Route path="/products/prices" element={<PreciosMasivosPage />} />
        <Route path="/products/resurtido" element={<ResurtidoPage />} />
        <Route path="/products/:id" element={<ProductDetailPage />} />
        <Route path="/products/categories" element={<CategoriesPage />} />
        <Route path="/catalog/brands" element={<BrandsPage />} />
        <Route path="/catalog/units" element={<UnitsPage />} />
        <Route path="/catalog/metodos-pago" element={<MetodosPagoPage />} />
        <Route path="/catalog/sucursales" element={<SucursalesPage />} />
        <Route path="/inventory" element={<InventoryPage />} />
        <Route path="/inventory/movements" element={<MovementsPage />} />
        <Route path="/sales" element={<SalesPage />} />
        <Route path="/sales/history" element={<SalesPage />} />
        <Route path="/sales/remisiones" element={<RemisionesPage />} />
        <Route path="/sales/facturas" element={<FacturasPage />} />
        <Route path="/purchases/orders" element={<PurchaseOrdersPage />} />
        <Route path="/purchases/receive" element={<PurchaseReceivePage />} />
        <Route path="/purchases/requisitions" element={<RequisitionsPage />} />
        <Route path="/clients" element={<ClientsPage />} />
        <Route path="/clients/estado-cuenta" element={<EstadoCuentaPage />} />
        <Route path="/clients/:id" element={<ClientDetailPage />} />
        <Route path="/providers" element={<ProvidersPage />} />
        <Route path="/accounts-receivable" element={<AccountsReceivablePage />} />
        <Route path="/accounts-receivable/aging" element={<AgingPage />} />
        <Route path="/accounts-payable" element={<AccountsPayablePage />} />
        <Route path="/warehouses" element={<WarehousesPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/reports/financial" element={<ReportesFinancieros />} />
        <Route path="/audit" element={<AuditPage />} />
        <Route path="/autorizaciones" element={<AutorizacionesPage />} />
        <Route path="/reparto" element={<RepartoPage />} />
        <Route path="/visitas" element={<VisitasPage />} />
        <Route path="/inventory/mermas" element={<MermasPage />} />
        <Route path="/inventory/transformaciones" element={<TransformacionesPage />} />
        <Route path="/catalog/motivos" element={<MotivosPage />} />
        <Route path="/users" element={<UsersPage />} />
        <Route path="/cfdi" element={<CfdiPage />} />
        <Route path="/commissions" element={<CommissionsPage />} />
        <Route path="/promotions" element={<PromotionsPage />} />
        <Route path="/cortes" element={<CortePage />} />
        <Route path="/inventory/lotes" element={<LotesPage />} />
        <Route path="/inventory/transfers" element={<TraspasosPage />} />
        <Route path="/roles" element={<RolesPage />} />
        <Route path="/configuracion" element={<ConfiguracionPage />} />
        <Route path="/configuracion/sincronizacion" element={<SincronizacionPage />} />
        <Route path="/cotizaciones" element={<CotizacionesPage />} />
        <Route path="/devoluciones" element={<DevolucionesPage />} />
        <Route path="/crm" element={<CrmPage />} />
        <Route path="/crm/actividades" element={<ActividadesPage />} />
        <Route path="/crm/recordatorios" element={<RecordatoriosPage />} />
        <Route path="/backup" element={<BackupPage />} />
        <Route path="/presupuestos" element={<PresupuestosPage />} />
        <Route path="/ecommerce/ordenes" element={<OrdenesEcommercePage />} />
        <Route path="/dashboard/executive" element={<ExecutiveDashboard />} />
        <Route path="/carta-porte" element={<CartaPortePage />} />
        <Route path="/cajas" element={<CajasPage />} />
        <Route path="/cajas/equipo" element={<EquipoCajaPage />} />
        <Route path="/products/etiquetas" element={<EtiquetasAnaquelPage />} />
        <Route path="/seguridad" element={<SeguridadPage />} />
        <Route path="/contable/cuentas" element={<CuentasPage />} />
        <Route path="/contable/polizas" element={<PolizasPage />} />
        <Route path="/contable/balanza" element={<BalanzaPage />} />
        <Route path="/contable/electronica" element={<ContabilidadElectronicaPage />} />
        <Route path="/bancos" element={<BancosPage />} />
        <Route path="/nomina" element={<NominaPage />} />
        <Route path="/precios" element={<ListasPreciosPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/dashboard/predictive" element={<PredictiveDashboard />} />
        <Route path="/admin/tenants" element={<TenantsPage />} />
        <Route path="/admin/email" element={<EmailPage />} />
        <Route path="/workflow" element={<WorkflowPage />} />
        <Route path="/providers/ocr" element={<OcrPage />} />
        <Route path="/pedidos" element={<PedidosPage />} />
        <Route path="/rutas" element={<RutasPage />} />
        <Route path="/agentes" element={<AgentesPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}
