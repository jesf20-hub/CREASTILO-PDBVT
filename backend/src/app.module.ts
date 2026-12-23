import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from './prisma/prisma.module';
import { CommonModule } from './common/common.module';
import { HealthModule } from './health/health.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { ProductsModule } from './products/products.module';
import { InventoryModule } from './inventory/inventory.module';
import { SalesModule } from './sales/sales.module';
import { PurchasesModule } from './purchases/purchases.module';
import { ClientsModule } from './clients/clients.module';
import { ProvidersModule } from './providers/providers.module';
import { AccountsReceivableModule } from './accounts-receivable/accounts-receivable.module';
import { AccountsPayableModule } from './accounts-payable/accounts-payable.module';
import { AuditModule } from './audit/audit.module';
import { ReportsModule } from './reports/reports.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { WarehousesModule } from './warehouses/warehouses.module';
import { CfdiModule } from './cfdi/cfdi.module';
import { CommissionsModule } from './commissions/commissions.module';
import { PromotionsModule } from './promotions/promotions.module';
import { MetodosPagoModule } from './metodos-pago/metodos-pago.module';
import { SucursalesModule } from './sucursales/sucursales.module';
import { SolicitudesCompraModule } from './solicitudes-compra/solicitudes-compra.module';
import { CortesModule } from './cortes/cortes.module';
import { RolesModule } from './roles/roles.module';
import { ConfiguracionModule } from './configuracion/configuracion.module';
import { CotizacionesModule } from './cotizaciones/cotizaciones.module';
import { DevolucionesModule } from './devoluciones/devoluciones.module';
import { BackupModule } from './backup/backup.module';
import { WebsocketsModule } from './websockets/websockets.module';
import { ContableModule } from './contable/contable.module';
import { CartaPorteModule } from './carta-porte/carta-porte.module';
import { PresupuestosModule } from './presupuestos/presupuestos.module';
import { CrmModule } from './crm/crm.module';
import { EcommerceModule } from './ecommerce/ecommerce.module';
import { PospdvModule } from './pospdv/pospdv.module';
import { CajasModule } from './cajas/cajas.module';
import { AiModule } from './ai/ai.module';
import { WhatsAppModule } from './whatsapp/whatsapp.module';
import { OcrModule } from './ocr/ocr.module';
import { SeguridadModule } from './seguridad/seguridad.module';
import { MotivosModule } from './motivos/motivos.module';
import { AutorizacionesModule } from './autorizaciones/autorizaciones.module';
import { RutasModule } from './rutas/rutas.module';
import { TraspasosModule } from './traspasos/traspasos.module';
import { VisitasModule } from './visitas/visitas.module';
import { MermasModule } from './mermas/mermas.module';
// Fase 3 (finanzas): ADR-013
import { BancosModule } from './bancos/bancos.module';
import { NominaModule } from './nomina/nomina.module';
// Fase 4: ADR-014
import { PreciosModule } from './precios/precios.module';
import { TransformacionesModule } from './transformaciones/transformaciones.module';
import { MovilModule } from './movil/movil.module';
import { SyncModule } from './sync/sync.module';
import { NotificationsModule } from './notifications/notifications.module';
import { WorkflowModule } from './workflow/workflow.module';
import { TenantModule } from './tenant/tenant.module';
import { PedidosModule } from './pedidos/pedidos.module';
// Fase 7: ADR-017
import { AgentesModule } from './agentes/agentes.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    PrismaModule,
    CommonModule,
    HealthModule,
    AuthModule,
    UsersModule,
    ProductsModule,
    InventoryModule,
    SalesModule,
    PurchasesModule,
    ClientsModule,
    ProvidersModule,
    AccountsReceivableModule,
    AccountsPayableModule,
    AuditModule,
    ReportsModule,
    DashboardModule,
    WarehousesModule,
    CfdiModule,
    CommissionsModule,
    PromotionsModule,
    MetodosPagoModule,
    SucursalesModule,
    SolicitudesCompraModule,
    CortesModule,
    RolesModule,
    ConfiguracionModule,
    CotizacionesModule,
    DevolucionesModule,
    BackupModule,
    WebsocketsModule,
    ContableModule,
    CartaPorteModule,
    PresupuestosModule,
    CrmModule,
    EcommerceModule,
    PospdvModule,
    CajasModule,
    AiModule,
    WhatsAppModule,
    OcrModule,
    NotificationsModule,
    WorkflowModule,
    TenantModule,
    PedidosModule,
    SeguridadModule,
    MotivosModule,
    AutorizacionesModule,
    RutasModule,
    TraspasosModule,
    VisitasModule,
    MermasModule,
    BancosModule,
    NominaModule,
    PreciosModule,
    TransformacionesModule,
    MovilModule,
    SyncModule,
    AgentesModule,
  ],
})
export class AppModule {}
