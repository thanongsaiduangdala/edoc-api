import { Injectable, Logger, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createPublicKey, KeyObject } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import jwt from 'jsonwebtoken';
import type { Algorithm, JwtPayload } from 'jsonwebtoken';

export interface SsoIdentity {
  subject: string;
  email: string | null;
  full_name: string | null;
  employee_code: string | null;
  phone: string | null;
}

const ALGORITHMS: Algorithm[] = ['RS256', 'RS384', 'RS512', 'PS256', 'ES256', 'ES384'];
const JWKS_TTL_MS = 10 * 60 * 1000;

@Injectable()
export class SsoService {
  private readonly logger = new Logger(SsoService.name);
  private jwks: { at: number; keys: Map<string, KeyObject> } | null = null;

  constructor(private readonly config: ConfigService) {}

  get enabled(): boolean {
    return this.config.get<string>('SSO_ENABLED') === 'true';
  }

  get autoProvision(): boolean {
    return this.config.get<string>('SSO_AUTO_PROVISION') === 'true';
  }

  publicConfig() {
    return {
      enabled: this.enabled,
      provider: this.config.get<string>('SSO_PROVIDER_NAME') ?? 'SSO',
      issuer: this.config.get<string>('SSO_ISSUER') ?? null,
      authorize_url: this.config.get<string>('SSO_AUTHORIZE_URL') ?? null,
      client_id: this.config.get<string>('SSO_AUDIENCE') ?? null,
      scope: 'openid profile email',
    };
  }

  async verify(idToken: string): Promise<SsoIdentity> {
    if (!this.enabled) throw new ServiceUnavailableException('SSO is not enabled on this server');
    const issuer = this.config.get<string>('SSO_ISSUER');
    const audience = this.config.get<string>('SSO_AUDIENCE');
    if (!issuer || !audience) throw new ServiceUnavailableException('SSO_ISSUER and SSO_AUDIENCE must be set');

    const decoded = jwt.decode(idToken, { complete: true });
    if (!decoded || typeof decoded === 'string') throw new UnauthorizedException('Invalid SSO token');
    const key = await this.keyFor(decoded.header.kid);

    let claims: JwtPayload;
    try {
      claims = jwt.verify(idToken, key, { algorithms: ALGORITHMS, issuer, audience, clockTolerance: 30 }) as JwtPayload;
    } catch (err: any) {
      throw new UnauthorizedException(err?.name === 'TokenExpiredError' ? 'SSO token has expired' : 'Invalid SSO token');
    }
    if (!claims.sub) throw new UnauthorizedException('SSO token has no subject');

    const claim = (envName: string, fallback: string): string | null => {
      const v = claims[this.config.get<string>(envName) ?? fallback];
      return typeof v === 'string' && v.trim() ? v.trim() : null;
    };
    return {
      subject: claims.sub,
      email: claim('SSO_EMAIL_CLAIM', 'email')?.toLowerCase() ?? null,
      full_name: claim('SSO_NAME_CLAIM', 'name'),
      employee_code: claim('SSO_EMPLOYEE_CLAIM', 'employee_id'),
      phone: claim('SSO_PHONE_CLAIM', 'phone_number'),
    };
  }

  private async keyFor(kid: string | undefined): Promise<KeyObject> {
    const pemPath = this.config.get<string>('SSO_PUBLIC_KEY_PATH');
    if (pemPath) return createPublicKey(fs.readFileSync(path.resolve(process.cwd(), pemPath)));

    const url = this.config.get<string>('SSO_JWKS_URL');
    if (!url) throw new ServiceUnavailableException('Set SSO_JWKS_URL or SSO_PUBLIC_KEY_PATH');

    if (!this.jwks || Date.now() - this.jwks.at > JWKS_TTL_MS || (kid && !this.jwks.keys.has(kid))) {
      await this.loadJwks(url);
    }
    const keys = this.jwks!.keys;
    const key = kid ? keys.get(kid) : keys.size === 1 ? [...keys.values()][0] : undefined;
    if (!key) throw new UnauthorizedException('SSO token is signed with an unknown key');
    return key;
  }

  private async loadJwks(url: string) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as { keys?: any[] };
      const keys = new Map<string, KeyObject>();
      for (const jwk of body.keys ?? []) {
        if (jwk.use && jwk.use !== 'sig') continue;
        try {
          keys.set(jwk.kid ?? `k${keys.size}`, createPublicKey({ key: jwk, format: 'jwk' }));
        } catch {
        }
      }
      this.jwks = { at: Date.now(), keys };
    } catch (err: any) {
      this.logger.error(`Could not load SSO signing keys from ${url}: ${err?.message}`);
      throw new ServiceUnavailableException('SSO provider is not reachable');
    }
  }
}
