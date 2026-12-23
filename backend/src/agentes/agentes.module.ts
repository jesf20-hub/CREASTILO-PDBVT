import { Module } from '@nestjs/common';
import { AgenteAlmacen } from './agente-almacen';
import { AgenteCompras } from './agente-compras';
import { AgenteFinanzas } from './agente-finanzas';
import { AgentesController } from './agentes.controller';
import { AgentesService } from './agentes.service';
import { CerebroService } from './cerebro.service';
import { MotorService } from './motor.service';

/** Agentes por departamento (ADR-017). El horario del motor sólo corre si está registrado aquí. */
@Module({
  controllers: [AgentesController],
  providers: [AgentesService, MotorService, CerebroService, AgenteAlmacen, AgenteCompras, AgenteFinanzas],
})
export class AgentesModule {}
