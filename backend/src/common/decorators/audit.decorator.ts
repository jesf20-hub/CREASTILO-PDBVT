import { SetMetadata } from '@nestjs/common';

export const AUDIT_KEY = 'audit';
export const Audit = (recursoTipo: string, accion: string, nivel: string = 'INFO') => {
  return (target: any, key?: string, descriptor?: PropertyDescriptor) => {
    SetMetadata(AUDIT_KEY, { recursoTipo, accion, nivel })(target, key, descriptor);
  };
};
