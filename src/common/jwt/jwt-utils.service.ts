import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { generateKeyPairSync } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import jwt from 'jsonwebtoken';
import type { SignOptions } from 'jsonwebtoken';
import type { JwtPayload, TokenType } from '../interfaces/jwt-payload.interface';

const ALGORITHM = 'RS512' as const;
const DEFAULT_PRIVATE_KEY_PATH = 'src/common/jwt/private.key';
const DEFAULT_PUBLIC_KEY_PATH = 'src/common/jwt/public.key';

@Injectable()
export class JwtUtilsService {
  readonly algorithm = ALGORITHM;
  private readonly logger = new Logger(JwtUtilsService.name);
  private readonly privateKey: Buffer;
  private readonly publicKey: Buffer;

  constructor(private readonly configService: ConfigService) {
    const envPriv = this.pemFromEnv('JWT_PRIVATE_KEY');
    const envPub = this.pemFromEnv('JWT_PUBLIC_KEY');
    if (envPriv && envPub) {
      this.privateKey = envPriv;
      this.publicKey = envPub;
      return;
    }
    if (envPriv || envPub) {
      throw new Error('Set both JWT_PRIVATE_KEY and JWT_PUBLIC_KEY in .env (or neither, to use the key files)');
    }
    const privPath = this.keyPath('JWT_PRIVATE_KEY_PATH', DEFAULT_PRIVATE_KEY_PATH);
    const pubPath = this.keyPath('JWT_PUBLIC_KEY_PATH', DEFAULT_PUBLIC_KEY_PATH);
    this.ensureKeys(privPath, pubPath);
    this.privateKey = fs.readFileSync(privPath);
    this.publicKey = fs.readFileSync(pubPath);
  }

  /** PEM stored in .env on one line, with line breaks written as \n */
  private pemFromEnv(name: string): Buffer | null {
    const v = this.configService.get<string>(name);
    return v ? Buffer.from(v.replace(/\\n/g, '\n'), 'utf8') : null;
  }

  sign(payload: Omit<JwtPayload, 'typ' | 'iat' | 'exp'>, type: TokenType): string {
    const options: SignOptions = { algorithm: ALGORITHM };
    const expiresIn =
      type === 'access'
        ? (this.configService.get<string>('JWT_TIME') ?? '1h')
        : (this.configService.get<string>('JWT_TIME_REFRESH') ?? '7d');
    options.expiresIn = /^\d+$/.test(expiresIn) ? Number(expiresIn) : (expiresIn as SignOptions['expiresIn']);
    return jwt.sign({ ...payload, typ: type }, this.privateKey, options);
  }

  verifyToken(token: string, expected: TokenType = 'access'): JwtPayload {
    let payload: JwtPayload;
    try {
      payload = jwt.verify(this.stripBearer(token), this.publicKey, {
        algorithms: [ALGORITHM],
      }) as unknown as JwtPayload;
    } catch (err: any) {
      if (err?.name === 'TokenExpiredError') {
        throw new UnauthorizedException('Token has expired');
      }
      throw new UnauthorizedException('Invalid token');
    }
    if (payload.typ !== expected) {
      throw new UnauthorizedException(`An ${expected} token is required`);
    }
    return payload;
  }

  accessTokenSeconds(): number | string {
    const v = this.configService.get<string>('JWT_TIME') ?? '1h';
    return /^\d+$/.test(v) ? Number(v) : v;
  }

  getPublicKey(): string {
    return this.publicKey.toString('utf8');
  }

  private stripBearer(token: string): string {
    return token.replace(/^Bearer\s+/i, '');
  }

  private keyPath(envName: string, fallback: string): string {
    return path.resolve(process.cwd(), this.configService.get<string>(envName) ?? fallback);
  }

  private ensureKeys(privPath: string, pubPath: string) {
    if (fs.existsSync(privPath) && fs.existsSync(pubPath)) return;
    if (this.configService.get<string>('NODE_ENV') === 'production') {
      throw new Error(`JWT keys not found (${privPath}, ${pubPath}). Run "npm run keys:gen" or set JWT_PRIVATE_KEY_PATH / JWT_PUBLIC_KEY_PATH.`);
    }
    const { publicKey, privateKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    fs.mkdirSync(path.dirname(privPath), { recursive: true });
    fs.writeFileSync(privPath, privateKey, { mode: 0o600 });
    fs.writeFileSync(pubPath, publicKey);
    this.logger.warn(`No JWT key pair found, generated a new one in ${path.dirname(privPath)}`);
  }
}
