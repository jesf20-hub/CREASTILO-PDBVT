import { Controller, Get, Post, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { SeguridadService } from './seguridad.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Seguridad')
@UseGuards(JwtAuthGuard)
@Controller('seguridad')
export class SeguridadController {
  constructor(private readonly service: SeguridadService) {}

  @Post('2fa/enable') async enable2FA(@CurrentUser('id') userId: number) { return this.service.enable2FA(userId); }
  @Post('2fa/disable') async disable2FA(@CurrentUser('id') userId: number) { return this.service.disable2FA(userId); }
  @Post('2fa/verify') async verify2FA(@CurrentUser('id') userId: number, @Query('token') token: string) { return this.service.verify2FA(userId, token); }

  @Get('access-log') async getAccessLog(@Query() q: any) { return this.service.getAccessLog(q); }

  @Get('inactivity') async checkInactivity(@CurrentUser('id') userId: number) { return this.service.checkInactivity(userId); }
  @Post('unlock/:id') async unlock(@Param('id') id: string) { return this.service.unlockUser(+id); }
}
