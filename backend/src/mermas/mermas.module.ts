import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { MermasController } from './mermas.controller';
import { MermasService } from './mermas.service';

@Module({
  imports: [PrismaModule],
  controllers: [MermasController],
  providers: [MermasService],
})
export class MermasModule {}
