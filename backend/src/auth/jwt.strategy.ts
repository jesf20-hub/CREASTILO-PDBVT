import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';

interface JwtPayload {
  sub: number;
  username: string;
  iat: number;
  exp: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private configService: ConfigService,
    private prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET'),
    });
  }

  async validate(payload: JwtPayload) {
    const user = await this.prisma.usuario.findUnique({
      where: { id: payload.sub },
      include: {
        roles: {
          include: { rol: true },
        },
      },
    });

    if (!user || user.estatus !== 'ACTIVO') {
      throw new UnauthorizedException('Usuario inactivo o no encontrado');
    }

    return {
      id: user.id,
      username: user.username,
      email: user.email,
      nombre: user.nombre,
      apellidos: user.apellidos,
      sucursalId: user.sucursalId,
      almacenId: user.almacenId,
      tenantId: user.tenantId,
      roles: user.roles.map((ur) => ({
        id: ur.rol.id,
        nombre: ur.rol.nombre,
        nivel: ur.rol.nivel,
      })),
    };
  }
}
