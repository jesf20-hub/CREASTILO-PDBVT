import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { SyncController, SyncNubeController } from './sync.controller';
import { SyncNubeService } from './sync-nube.service';
import { SyncTiendaService } from './sync-tienda.service';
import { SyncTokenGuard } from './sync-token.guard';

/** Sucursales con servidor propio que se sincroniza con el principal (Fase 4, ADR-014). */
@Module({
  imports: [PrismaModule],
  controllers: [SyncController, SyncNubeController],
  providers: [SyncNubeService, SyncTiendaService, SyncTokenGuard],
})
export class SyncModule {}
