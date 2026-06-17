import { SetMetadata } from '@nestjs/common';

export const RATE_LIMIT_KEY = 'rateLimit';
export const RATE_LIMIT_WINDOW_KEY = 'rateLimitWindow';
export const RateLimit = (limit: number, windowMs: number = 60000) => {
  return (target: any, key?: string, descriptor?: PropertyDescriptor) => {
    SetMetadata(RATE_LIMIT_KEY, limit)(target, key, descriptor);
    SetMetadata(RATE_LIMIT_WINDOW_KEY, windowMs)(target, key, descriptor);
  };
};
