import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Brackets, DataSource, EntityManager, In } from 'typeorm';
import { ROLE_MANAGER_PERMISSION } from '../../common/constants/permission-catalog';
import { AuthSource, UserStatus } from '../../common/enums/user-management.enum';
import type { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { paginate } from '../../common/interfaces/pagination.interface';
import { assertNotSelfAssign } from '../../common/guards/role-grant.rules';
import { generateTempPassword, hashPassword } from '../../common/utils/password.util';
import { CreateUserPositionDto } from '../../dto/create-user-position.dto';
import { CreateUserRefDto } from '../../dto/create-user-ref.dto';
import { FindUsersDto, ResetPasswordDto, SetUserRoleDto, UpdateUserRefDto } from '../../dto/update-user-ref.dto';
import { Role } from '../../models/role.entity';
import { UserPosition } from '../../models/user-position.entity';
import { UserRef } from '../../models/user-ref.entity';
import { AccessService, EFFECTIVE_ROLE_SQL } from '../../shared/access.service';
import { addDays, today } from '../../shared/functions/date';
import { HELD_TODAY_SQL, UserPositionService } from '../user-position/user-position.service';

export function statusOf(u: Pick<UserRef, 'is_active' | 'is_locked'>): UserStatus {
  if (u.is_locked) return UserStatus.LOCKED;
  if (!u.is_active) return UserStatus.INACTIVE;
  return UserStatus.ACTIVE;
}

@Injectable()
export class UserRefService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly access: AccessService,
    private readonly userPositions: UserPositionService,
  ) {}


  async findAll(q: FindUsersDto) {
    const qb = this.dataSource.manager.createQueryBuilder(UserRef, 'u');
    if (q.include_deleted) qb.withDeleted();
    if (q.status === UserStatus.ACTIVE) qb.andWhere('u.is_active = true AND u.is_locked = false');
    if (q.status === UserStatus.INACTIVE) qb.andWhere('u.is_active = false');
    if (q.status === UserStatus.LOCKED) qb.andWhere('u.is_locked = true');
    if (q.auth_source) qb.andWhere('u.auth_source = :src', { src: q.auth_source });
    if (q.role_id) qb.andWhere(`${EFFECTIVE_ROLE_SQL} = :rid`, { rid: q.role_id });
    if (q.org_unit_id) {
      qb.andWhere(
        `EXISTS (SELECT 1 FROM user_position up JOIN position p ON p.id = up.position_id
                 WHERE up.user_id = u.id AND p.org_unit_id = :ou AND ${HELD_TODAY_SQL})`,
        { ou: q.org_unit_id },
      );
    }
    if (q.search) {
      const s = `%${q.search}%`;
      qb.andWhere(
        new Brackets((w) =>
          w
            .where('u.full_name ILIKE :s', { s })
            .orWhere('u.display_name ILIKE :s', { s })
            .orWhere('u.email ILIKE :s', { s })
            .orWhere('u.phone ILIKE :s', { s })
            .orWhere('u.employee_code ILIKE :s', { s })
            .orWhere(
              `EXISTS (SELECT 1 FROM user_position up JOIN position p ON p.id = up.position_id
                       JOIN org_unit ou ON ou.id = p.org_unit_id
                       WHERE up.user_id = u.id AND ${HELD_TODAY_SQL}
                         AND (p.title ILIKE :s OR ou.name_lo ILIKE :s OR ou.name_en ILIKE :s))`,
              { s },
            ),
        ),
      );
    }
    qb.orderBy('u.full_name', q.sort === 'desc' ? 'DESC' : 'ASC').addOrderBy('u.id', 'ASC');
    const [rows, total] = await qb.skip((q.page - 1) * q.limit).take(q.limit).getManyAndCount();
    return paginate(await this.views(rows), total, q.page, q.limit);
  }

  async findOne(id: number) {
    const user = await this.dataSource.manager.findOne(UserRef, { where: { id }, withDeleted: true });
    if (!user) throw new NotFoundException(`User ${id} not found`);
    return (await this.views([user]))[0];
  }

  async positions(id: number, all = false) {
    await this.findOne(id);
    const qb = this.dataSource.manager
      .createQueryBuilder(UserPosition, 'up')
      .innerJoinAndSelect('up.position', 'p')
      .innerJoinAndSelect('p.org_unit', 'ou')
      .where('up.user_id = :id', { id });
    if (!all) qb.andWhere(HELD_TODAY_SQL);
    return qb.orderBy('up.start_date', 'DESC').getMany();
  }


  create(dto: CreateUserRefDto, actor: AuthUser) {
    if (dto.role_id && !actor.permissions.includes(ROLE_MANAGER_PERMISSION)) {
      throw new ForbiddenException(`Giving a user a role needs the ${ROLE_MANAGER_PERMISSION} permission`);
    }
    const tempPassword = dto.password ? null : generateTempPassword();
    return this.dataSource
      .transaction(async (m) => {
        await this.assertUnique(m, { email: dto.email, employee_code: dto.employee_code });
        if (dto.role_id) await this.assertRole(m, dto.role_id);
        const user = await m.save(
          m.create(UserRef, {
            full_name: dto.full_name,
            display_name: dto.display_name ?? null,
            email: dto.email,
            phone: dto.phone ?? null,
            employee_code: dto.employee_code ?? null,
            password_hash: await hashPassword(dto.password ?? tempPassword!),
            password_changed_at: new Date(),
            must_change_password: dto.must_change_password ?? true,
            auth_source: AuthSource.LOCAL,
            role_id: dto.role_id ?? null,
          }),
        );
        if (dto.position_id) {
          await this.userPositions.assign(m, {
            user_id: user.id,
            position_id: dto.position_id,
            start_date: dto.position_start_date,
          });
        }
        return user.id;
      })
      .then(async (id) => {
        const view = await this.findOne(id);
        return tempPassword ? { ...view, temporary_password: tempPassword } : view;
      });
  }

  update(id: number, dto: UpdateUserRefDto) {
    return this.dataSource
      .transaction(async (m) => {
        const user = await this.mustFind(m, id);
        await this.assertUnique(
          m,
          {
            email: dto.email !== undefined && dto.email !== user.email ? dto.email : undefined,
            employee_code: dto.employee_code !== undefined && dto.employee_code !== user.employee_code ? dto.employee_code : undefined,
          },
          id,
        );
        Object.assign(user, dto);
        await m.save(user);
        return id;
      })
      .then(() => this.findOne(id));
  }

  setRole(id: number, dto: SetUserRoleDto) {
    return this.dataSource
      .transaction(async (m) => {
        const user = await this.mustFind(m, id);
        if (dto.role_id) await this.assertRole(m, dto.role_id);
        user.role_id = dto.role_id ?? null;
        await m.save(user);
        await this.access.assertRoleManagerRemains(m);
        return id;
      })
      .then(() => this.findOne(id));
  }

  activate(id: number) {
    return this.dataSource
      .transaction(async (m) => {
        const user = await this.mustFind(m, id);
        user.is_active = true;
        await m.save(user);
        return id;
      })
      .then(() => this.findOne(id));
  }

  deactivate(id: number, actor: AuthUser) {
    if (id === actor.id) throw new BadRequestException('You cannot deactivate your own account');
    return this.dataSource
      .transaction(async (m) => {
        const user = await this.mustFind(m, id);
        user.is_active = false;
        await m.save(user);
        await m.increment(UserRef, { id }, 'token_version', 1);
        await this.access.assertRoleManagerRemains(m);
        return id;
      })
      .then(() => this.findOne(id));
  }

  unlock(id: number) {
    return this.dataSource
      .transaction(async (m) => {
        const user = await this.mustFind(m, id);
        user.is_locked = false;
        user.locked_at = null;
        user.failed_login_count = 0;
        await m.save(user);
        return id;
      })
      .then(() => this.findOne(id));
  }

  resetPassword(id: number, dto: ResetPasswordDto) {
    const tempPassword = dto.new_password ? null : generateTempPassword();
    return this.dataSource
      .transaction(async (m) => {
        const user = await this.mustFind(m, id);
        await m.update(
          UserRef,
          { id },
          {
            password_hash: await hashPassword(dto.new_password ?? tempPassword!),
            password_changed_at: new Date(),
            must_change_password: dto.must_change_password ?? true,
            is_locked: false,
            locked_at: null,
            failed_login_count: 0,
          },
        );
        await m.increment(UserRef, { id }, 'token_version', 1);
        return user.id;
      })
      .then(async (uid) => ({
        user: await this.findOne(uid),
        ...(tempPassword ? { temporary_password: tempPassword } : {}),
      }));
  }

  remove(id: number, actor: AuthUser) {
    if (id === actor.id) throw new BadRequestException('You cannot delete your own account');
    return this.dataSource.transaction(async (m) => {
      const user = await this.mustFind(m, id);
      await this.userPositions.closeAllForUser(m, id, addDays(today(), -1));
      user.is_active = false;
      await m.save(user);
      await m.increment(UserRef, { id }, 'token_version', 1);
      await m.softDelete(UserRef, { id });
      await this.access.assertRoleManagerRemains(m);
      return { id, deleted: true };
    });
  }

  restore(id: number) {
    return this.dataSource
      .transaction(async (m) => {
        const user = await m.findOne(UserRef, { where: { id }, withDeleted: true });
        if (!user) throw new NotFoundException(`User ${id} not found`);
        if (!user.deleted_at) throw new ConflictException('User is not deleted');
        await this.assertUnique(m, { email: user.email ?? undefined, employee_code: user.employee_code ?? undefined }, id);
        await m.restore(UserRef, { id });
        return id;
      })
      .then(() => this.findOne(id));
  }

  addPosition(id: number, dto: Omit<CreateUserPositionDto, 'user_id'>, actor: AuthUser) {
    assertNotSelfAssign(actor, id);
    return this.dataSource.transaction(async (m) => {
      await this.mustFind(m, id);
      const row = await this.userPositions.assign(m, { ...dto, user_id: id });
      await this.access.assertRoleManagerRemains(m);
      return row;
    });
  }


  async views(users: UserRef[], m?: EntityManager) {
    const ids = users.map((u) => u.id);
    const roleIds = await this.access.effectiveRoleIds(ids, m);
    const wanted = [...new Set([...roleIds.values(), ...users.map((u) => u.role_id)].filter((x): x is number => !!x))];
    const roles = wanted.length ? await (m ?? this.dataSource.manager).find(Role, { where: { id: In(wanted) } }) : [];
    const roleById = new Map(roles.map((r) => [r.id, r]));
    const held = await this.userPositions.heldToday(ids, m);

    return users.map((u) => {
      const effective = roleById.get(roleIds.get(u.id) ?? -1) ?? null;
      const own = u.role_id ? (roleById.get(u.role_id) ?? null) : null;
      return {
        id: u.id,
        employee_code: u.employee_code,
        full_name: u.full_name,
        display_name: u.display_name,
        email: u.email,
        phone: u.phone,
        auth_source: u.auth_source,
        external_id: u.external_id,
        status: statusOf(u),
        is_active: u.is_active,
        is_locked: u.is_locked,
        is_deleted: !!u.deleted_at,
        must_change_password: u.must_change_password,
        failed_login_count: u.failed_login_count,
        last_login_at: u.last_login_at,
        synced_at: u.synced_at,
        role_id: u.role_id,
        role: effective
          ? { id: effective.id, code: effective.code, name: effective.name, clearance: effective.clearance, mfa_required: effective.mfa_required }
          : null,
        role_from: own ? 'user' : effective ? 'position' : null,
        positions: held
          .filter((h) => h.user_id === u.id)
          .map((h) => ({
            user_position_id: h.id,
            position_id: h.position_id,
            code: h.position?.code,
            title: h.position?.title,
            level: h.position?.level,
            org_unit: h.position?.org_unit
              ? { id: h.position.org_unit.id, code: h.position.org_unit.code, name_lo: h.position.org_unit.name_lo, name_en: h.position.org_unit.name_en }
              : null,
            start_date: h.start_date,
            end_date: h.end_date,
            is_primary: h.is_primary,
            is_acting: h.is_acting,
            source: h.source,
          })),
        created_at: u.created_at,
        updated_at: u.updated_at,
        deleted_at: u.deleted_at,
      };
    });
  }


  private async mustFind(m: EntityManager, id: number) {
    const user = await m.findOne(UserRef, { where: { id } });
    if (!user) throw new NotFoundException(`User ${id} not found`);
    return user;
  }

  private async assertRole(m: EntityManager, id: number) {
    if (!(await m.existsBy(Role, { id }))) throw new NotFoundException(`Role ${id} not found`);
  }

  private async assertUnique(m: EntityManager, v: { email?: string; employee_code?: string }, exceptId?: number) {
    if (v.email) {
      const qb = m.createQueryBuilder(UserRef, 'u').where('lower(u.email) = lower(:e)', { e: v.email });
      if (exceptId) qb.andWhere('u.id <> :id', { id: exceptId });
      if (await qb.getExists()) throw new ConflictException(`Email ${v.email} is already used`);
    }
    if (v.employee_code) {
      const qb = m.createQueryBuilder(UserRef, 'u').where('u.employee_code = :c', { c: v.employee_code });
      if (exceptId) qb.andWhere('u.id <> :id', { id: exceptId });
      if (await qb.getExists()) throw new ConflictException(`Employee code ${v.employee_code} is already used`);
    }
  }
}
