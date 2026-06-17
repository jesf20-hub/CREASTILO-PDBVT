import { Global, Module } from '@nestjs/common';
import { NotificationsGateway } from './websockets.gateway';
import { PrismaModule } from '../prisma/prisma.module';

@Global()
@Module({
  imports: [PrismaModule],
  providers: [NotificationsGateway],
  exports: [NotificationsGateway],
})
export class WebsocketsModule {}
