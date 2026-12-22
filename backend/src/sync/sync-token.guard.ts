import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { SyncNubeService } from './sync-nube.service';

/** Autentica al servidor de una tienda: cabeceras X-Sucursal y X-Sync-Token. */
@Injectable()
export class SyncTokenGuard implements CanActivate {
  constructor(private readonly nube: SyncNubeService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    req.sucursalSync = await this.nube.autenticar(req.headers['x-sucursal'], req.headers['x-sync-token']);
    return true;
  }
}
