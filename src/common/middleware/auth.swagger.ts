import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { timingSafeEqual } from 'crypto';

@Injectable()
export class AuthSwagger implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const user = process.env.SWAGGER_USER;
    const password = process.env.SWAGGER_PASSWORD;
    if (!user || !password) return next();

    const b64auth = (req.headers.authorization || '').split(' ')[1] || '';
    const decoded = Buffer.from(b64auth, 'base64').toString();
    const sep = decoded.indexOf(':');
    const login = sep >= 0 ? decoded.slice(0, sep) : '';
    const pass = sep >= 0 ? decoded.slice(sep + 1) : '';

    if (safeEqual(login, user) && safeEqual(pass, password)) return next();

    res.set('WWW-Authenticate', 'Basic realm="E-Doc API docs"');
    res.status(401).send('Authentication required.');
  }
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
