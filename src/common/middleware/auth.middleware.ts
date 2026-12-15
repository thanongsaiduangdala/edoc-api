import { Injectable, NestMiddleware, UnauthorizedException } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { JwtUtilsService } from '../jwt/jwt-utils.service';
import { AccessService } from '../../shared/access.service';

@Injectable()
export class AuthMiddleware implements NestMiddleware {
  constructor(
    private readonly jwtUtils: JwtUtilsService,
    private readonly access: AccessService,
  ) {}

  async use(req: Request, _res: Response, next: NextFunction) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !/^Bearer\s+\S+/i.test(authHeader)) {
      throw new UnauthorizedException('Authorization token missing or invalid');
    }

    const payload = this.jwtUtils.verifyToken(authHeader, 'access');
    const loaded = await this.access.loadForRequest(Number(payload.user_id));

    if (!loaded || loaded.user.deleted_at) {
      throw new UnauthorizedException('User not found');
    }
    if (loaded.user.token_version !== payload.tv) {
      throw new UnauthorizedException('Session has ended, please sign in again');
    }
    if (!loaded.user.is_active) {
      throw new UnauthorizedException('Your account is deactivated');
    }
    if (loaded.user.is_locked) {
      throw new UnauthorizedException('Your account is locked, contact an administrator');
    }

    (req as any).user = loaded.auth;
    next();
  }
}
