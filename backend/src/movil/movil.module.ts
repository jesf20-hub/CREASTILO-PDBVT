import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { PedidosModule } from '../pedidos/pedidos.module';
import { RutasModule } from '../rutas/rutas.module';
import { VisitasModule } from '../visitas/visitas.module';
import { PreciosModule } from '../precios/precios.module';
import { MovilController } from './movil.controller';
import { MovilService } from './movil.service';

@Module({
  imports: [PrismaModule, PedidosModule, RutasModule, VisitasModule, PreciosModule],
  controllers: [MovilController],
  providers: [MovilService],
})
export class MovilModule {}
