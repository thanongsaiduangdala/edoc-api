import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';

@Injectable()
export class DevOnlyGuard implements CanActivate {
  canActivate(_ctx: ExecutionContext) {
    return process.env.NODE_ENV !== 'production';
  }
}
