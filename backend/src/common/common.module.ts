import { Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { GlobalExceptionFilter } from './filters/global-exception.filter';
import { ResponseInterceptor } from './interceptors/response.interceptor';
import { AuditInterceptor } from './interceptors/audit.interceptor';
import { CacheService } from './services/cache.service';
import { TenantScopeService } from './services/tenant-scope.service';
import { SupervisorService } from './services/supervisor.service';
import { InventarioLotesService } from './services/inventario-lotes.service';

@Global()
@Module({
  providers: [
    CacheService,
    TenantScopeService,
    SupervisorService,
    InventarioLotesService,
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
  exports: [CacheService, TenantScopeService, SupervisorService, InventarioLotesService],
})
export class CommonModule {}
