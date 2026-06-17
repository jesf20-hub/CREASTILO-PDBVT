import { Module } from '@nestjs/common';
import { ClientsController } from './clients.controller';
import { ClientsService } from './clients.service';
import { EstadoCuentaService } from './estado-cuenta.service';

@Module({
  controllers: [ClientsController],
  providers: [ClientsService, EstadoCuentaService],
  exports: [ClientsService, EstadoCuentaService],
})
export class ClientsModule {}
