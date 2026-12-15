import { BadRequestException, ForbiddenException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { JwtUtilsService } from '../../common/jwt/jwt-utils.service';
import { AuthSource } from '../../common/enums/user-management.enum';
import type { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { DUMMY_HASH, hashPassword, verifyPassword } from '../../common/utils/password.util';
import { ChangePasswordDto, LoginDto } from '../../dto/auth.dto';
import { UserRef } from '../../models/user-ref.entity';
import { AccessService } from '../../shared/access.service';
import { UserRefService } from '../user-ref/user-ref.service';
import { SsoService } from './sso.service';

const LOCKED_MESSAGE = 'Too many wrong passwords. The account is locked, contact an administrator (ບັນຊີຖືກລັອກ)';
const GENERIC_MESSAGE = 'Invalid email or password (ອີເມວ ຫຼື ລະຫັດຜ່ານບໍ່ຖືກຕ້ອງ)';

@Injectable()
export class AuthService {
  private readonly logger = new Logger('Auth');

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly jwtUtils: JwtUtilsService,
    private readonly config: ConfigService,
    private readonly access: AccessService,
    private readonly users: UserRefService,
    private readonly sso: SsoService,
  ) {}

  private get maxFails(): number {
    return Number(this.config.get<string>('LOGIN_MAX_FAILS') ?? 5);
  }

  async login({ email, password }: LoginDto, ip?: string) {
    const repo = this.dataSource.getRepository(UserRef);
    const user = await repo
      .createQueryBuilder('u')
      .addSelect(['u.password_hash', 'u.token_version'])
      .where('lower(u.email) = lower(:email)', { email: email.trim() })
      .getOne();

    const passwordOk = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);

    if (!user || !user.password_hash) {
      this.logger.warn(`Login failed for ${email} from ${ip}: unknown email or no password`);
      throw new UnauthorizedException(GENERIC_MESSAGE);
    }
    if (!passwordOk) {
      if (user.is_active && !user.is_locked) {
        const fails = user.failed_login_count + 1;
        const lock = fails >= this.maxFails;
        await repo.update({ id: user.id }, { failed_login_count: fails, is_locked: lock, locked_at: lock ? new Date() : null });
        this.logger.warn(`Login failed for user ${user.id} from ${ip} (${fails}/${this.maxFails})${lock ? ', account locked' : ''}`);
        if (lock) throw new UnauthorizedException(LOCKED_MESSAGE);
      }
      throw new UnauthorizedException(GENERIC_MESSAGE);
    }
    if (user.is_locked) throw new UnauthorizedException(LOCKED_MESSAGE);
    if (!user.is_active) throw new UnauthorizedException('Your account is deactivated (ບັນຊີຖືກປິດໃຊ້ງານ)');

    await repo.update({ id: user.id }, { failed_login_count: 0, last_login_at: new Date() });
    this.logger.log(`Login ok for user ${user.id} from ${ip}`);
    return this.issue(user);
  }

  async refresh(refreshToken: string) {
    const payload = this.jwtUtils.verifyToken(refreshToken, 'refresh');
    const user = await this.dataSource
      .getRepository(UserRef)
      .createQueryBuilder('u')
      .addSelect('u.token_version')
      .where('u.id = :id', { id: payload.user_id })
      .getOne();
    if (!user || user.token_version !== payload.tv) throw new UnauthorizedException('Session has ended, please sign in again');
    if (!user.is_active) throw new UnauthorizedException('Your account is deactivated');
    if (user.is_locked) throw new UnauthorizedException(LOCKED_MESSAGE);
    return this.issue(user);
  }

  async logout(userId: number) {
    await this.dataSource.getRepository(UserRef).increment({ id: userId }, 'token_version', 1);
    return { logged_out: true };
  }

  async me(auth: AuthUser) {
    const user = await this.users.findOne(auth.id);
    return { ...user, permissions: auth.permissions, clearance: auth.clearance };
  }

  async changePassword(auth: AuthUser, dto: ChangePasswordDto) {
    const repo = this.dataSource.getRepository(UserRef);
    const user = await repo
      .createQueryBuilder('u')
      .addSelect('u.password_hash')
      .where('u.id = :id', { id: auth.id })
      .getOne();
    if (!user) throw new UnauthorizedException();
    if (!(await verifyPassword(dto.current_password, user.password_hash))) {
      throw new BadRequestException('Current password is wrong');
    }
    if (dto.current_password === dto.new_password) throw new BadRequestException('The new password must be different from the current one');
    await repo.update(
      { id: user.id },
      { password_hash: await hashPassword(dto.new_password), password_changed_at: new Date(), must_change_password: false },
    );
    await repo.increment({ id: user.id }, 'token_version', 1);
    const fresh = await repo.createQueryBuilder('u').addSelect('u.token_version').where('u.id = :id', { id: user.id }).getOne();
    return this.issue(fresh!);
  }

  ssoConfig() {
    return this.sso.publicConfig();
  }

  async ssoLogin(idToken: string, ip?: string) {
    const id = await this.sso.verify(idToken);
    const repo = this.dataSource.getRepository(UserRef);

    let user =
      (await repo.findOne({ where: { external_id: id.subject } })) ??
      (id.employee_code ? await repo.findOne({ where: { employee_code: id.employee_code } }) : null) ??
      (id.email ? await repo.createQueryBuilder('u').where('lower(u.email) = :e', { e: id.email }).getOne() : null);

    if (!user) {
      if (!this.sso.autoProvision) {
        throw new ForbiddenException('No E-Doc account is linked to this SSO user. Ask an administrator to add you.');
      }
      user = await repo.save(
        repo.create({
          external_id: id.subject,
          email: id.email,
          full_name: id.full_name ?? id.email ?? id.subject,
          employee_code: id.employee_code,
          phone: id.phone,
          auth_source: AuthSource.SSO,
          synced_at: new Date(),
        }),
      );
      this.logger.log(`SSO: created user ${user.id} for subject ${id.subject}`);
    } else {
      if (user.external_id && user.external_id !== id.subject) {
        throw new ForbiddenException('This E-Doc account is linked to a different SSO user');
      }
      await repo.update(
        { id: user.id },
        {
          external_id: id.subject,
          ...(id.full_name ? { full_name: id.full_name } : {}),
          ...(id.phone ? { phone: id.phone } : {}),
          synced_at: new Date(),
        },
      );
    }

    if (user.is_locked) throw new UnauthorizedException(LOCKED_MESSAGE);
    if (!user.is_active) throw new UnauthorizedException('Your account is deactivated (ບັນຊີຖືກປິດໃຊ້ງານ)');
    await repo.update({ id: user.id }, { last_login_at: new Date(), failed_login_count: 0 });
    this.logger.log(`SSO login ok for user ${user.id} from ${ip}`);

    const fresh = await repo.createQueryBuilder('u').addSelect('u.token_version').where('u.id = :id', { id: user.id }).getOne();
    return this.issue(fresh!);
  }

  getKey() {
    return { algorithm: this.jwtUtils.algorithm, publicKey: this.jwtUtils.getPublicKey() };
  }

  private async issue(user: UserRef) {
    const base = {
      user_id: user.id,
      userName: user.display_name ?? user.full_name,
      email: user.email,
      tv: user.token_version,
    };
    const role = await this.access.effectiveRole(user.id);
    return {
      accessToken: this.jwtUtils.sign(base, 'access'),
      refreshToken: this.jwtUtils.sign(base, 'refresh'),
      tokenType: 'Bearer',
      expiresIn: this.jwtUtils.accessTokenSeconds(),
      must_change_password: user.must_change_password,
      mfa_required: role?.mfa_required ?? false,
      user: (await this.users.views([user]))[0],
      permissions: this.access.toAuthUser(user, role).permissions,
    };
  }
}
