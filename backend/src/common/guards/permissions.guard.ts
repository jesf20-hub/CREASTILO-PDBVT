import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredPermissions || requiredPermissions.length === 0) return true;

    const { user } = context.switchToHttp().getRequest();
    if (!user) throw new ForbiddenException('Usuario no autenticado');

    const userWithRoles = await this.prisma.usuario.findUnique({
      where: { id: user.id },
      include: {
        roles: {
          include: {
            rol: {
              include: { permisos: { include: { permiso: true } } },
            },
          },
        },
      },
    });

    if (!userWithRoles) throw new ForbiddenException('Usuario no encontrado');

    const userPermissions = new Set<string>();
    for (const ur of userWithRoles.roles) {
      for (const rp of ur.rol.permisos) {
        userPermissions.add(rp.permiso.nombre);
      }
    }

    const hasPermission = requiredPermissions.some((perm) => userPermissions.has(perm));
    if (!hasPermission) throw new ForbiddenException('Permiso denegado');

    return true;
  }
}
