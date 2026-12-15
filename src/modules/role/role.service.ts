import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In } from 'typeorm';
import { CreateRoleDto, UpdateRoleDto } from '../../dto/role.dto';
import { Permission } from '../../models/permission.entity';
import { Position } from '../../models/position.entity';
import { Role } from '../../models/role.entity';
import { UserRef } from '../../models/user-ref.entity';
import { AccessService, EFFECTIVE_ROLE_SQL } from '../../shared/access.service';

export interface RoleView {
  id: number;
  code: string;
  name: string;
  description: string | null;
  clearance: number;
  mfa_required: boolean;
  is_system: boolean;
  permissions: string[];
  user_count: number;
  position_count: number;
  created_at: Date;
  updated_at: Date;
}

@Injectable()
export class RoleService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly access: AccessService,
  ) {}

  async findAll(search?: string): Promise<RoleView[]> {
    const roles = await this.dataSource.manager.find(Role, {
      relations: { permissions: true },
      order: { sort_order: 'ASC', id: 'ASC' },
    });
    const counts = await this.counts();
    const words = (search ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    return roles
      .map((r) => this.view(r, counts))
      .filter((v) => {
        if (!words.length) return true;
        const text = [v.name, v.code, v.description ?? '', ...v.permissions].join(' ').toLowerCase();
        return words.every((w) => text.includes(w));
      });
  }

  async findOne(id: number): Promise<RoleView> {
    const role = await this.dataSource.manager.findOne(Role, { where: { id }, relations: { permissions: true } });
    if (!role) throw new NotFoundException(`Role ${id} not found`);
    return this.view(role, await this.counts());
  }

  async users(id: number) {
    await this.findOne(id);
    return this.dataSource.manager
      .createQueryBuilder(UserRef, 'u')
      .select(['u.id', 'u.full_name', 'u.display_name', 'u.email', 'u.is_active', 'u.is_locked', 'u.role_id'])
      .where(`${EFFECTIVE_ROLE_SQL} = :id`, { id })
      .orderBy('u.full_name', 'ASC')
      .getMany();
  }

  create(dto: CreateRoleDto) {
    return this.dataSource.transaction(async (m) => {
      await this.assertNameFree(m, dto.name);
      const permissions = await this.resolvePermissions(m, dto.permissions);
      const role = m.create(Role, {
        code: `R-${Date.now().toString(36).toUpperCase()}`,
        name: dto.name,
        description: dto.description ?? null,
        clearance: dto.clearance ?? 1,
        mfa_required: dto.mfa_required ?? false,
        is_system: false,
        permissions,
      });
      const saved = await m.save(role);
      return this.view(saved, await this.counts(m));
    });
  }

  update(id: number, dto: UpdateRoleDto) {
    return this.dataSource.transaction(async (m) => {
      const role = await m.findOne(Role, { where: { id }, relations: { permissions: true } });
      if (!role) throw new NotFoundException(`Role ${id} not found`);
      if (dto.name !== undefined) {
        await this.assertNameFree(m, dto.name, id);
        role.name = dto.name;
      }
      if (dto.description !== undefined) role.description = dto.description || null;
      if (dto.clearance !== undefined) role.clearance = dto.clearance;
      if (dto.mfa_required !== undefined) role.mfa_required = dto.mfa_required;
      if (dto.permissions !== undefined) role.permissions = await this.resolvePermissions(m, dto.permissions);
      const saved = await m.save(role);
      await this.access.assertRoleManagerRemains(m);
      return this.view(saved, await this.counts(m));
    });
  }

  remove(id: number) {
    return this.dataSource.transaction(async (m) => {
      const role = await m.findOne(Role, { where: { id } });
      if (!role) throw new NotFoundException(`Role ${id} not found`);
      if (role.is_system) throw new ConflictException('System roles cannot be deleted');
      const users = await m.count(UserRef, { where: { role_id: id } });
      if (users) {
        throw new ConflictException(
          `${users} user(s) have this role. Give them another role first (ມີຜູ້ໃຊ້ ${users} ຄົນໃຊ້ບົດບາດນີ້ · ປ່ຽນບົດບາດໃຫ້ເຂົາກ່ອນ)`,
        );
      }
      const positions = await m.count(Position, { where: { role_id: id } });
      if (positions) {
        throw new ConflictException(`${positions} position(s) use this role as their default. Change them first.`);
      }
      await m.query(`UPDATE user_ref SET role_id = NULL WHERE role_id = $1 AND deleted_at IS NOT NULL`, [id]);
      await m.delete(Role, { id });
      return { id, deleted: true };
    });
  }

  private async assertNameFree(m: EntityManager, name: string, exceptId?: number) {
    const qb = m.createQueryBuilder(Role, 'r').where('lower(r.name) = lower(:name)', { name: name.trim() });
    if (exceptId) qb.andWhere('r.id <> :id', { id: exceptId });
    if (await qb.getExists()) throw new ConflictException('A role with this name already exists (ມີບົດບາດຊື່ນີ້ແລ້ວ)');
  }

  private async resolvePermissions(m: EntityManager, keys: string[]): Promise<Permission[]> {
    if (!keys.length) return [];
    const found = await m.find(Permission, { where: { key: In(keys) } });
    const missing = keys.filter((k) => !found.some((p) => p.key === k));
    if (missing.length) throw new BadRequestException(`Unknown permission(s): ${missing.join(', ')}`);
    return found;
  }

  private async counts(m?: EntityManager) {
    const mgr = m ?? this.dataSource.manager;
    const users: { role_id: number; n: string }[] = await mgr.query(
      `SELECT role_id, count(*) AS n FROM (
         SELECT ${EFFECTIVE_ROLE_SQL} AS role_id FROM user_ref u WHERE u.deleted_at IS NULL
       ) x WHERE role_id IS NOT NULL GROUP BY role_id`,
    );
    const positions: { role_id: number; n: string }[] = await mgr.query(
      `SELECT role_id, count(*) AS n FROM position WHERE role_id IS NOT NULL GROUP BY role_id`,
    );
    return {
      users: new Map(users.map((r) => [Number(r.role_id), Number(r.n)])),
      positions: new Map(positions.map((r) => [Number(r.role_id), Number(r.n)])),
    };
  }

  private view(r: Role, counts: { users: Map<number, number>; positions: Map<number, number> }): RoleView {
    return {
      id: r.id,
      code: r.code,
      name: r.name,
      description: r.description,
      clearance: r.clearance,
      mfa_required: r.mfa_required,
      is_system: r.is_system,
      permissions: (r.permissions ?? [])
        .slice()
        .sort((a, b) => a.sort_order - b.sort_order || a.key.localeCompare(b.key))
        .map((p) => p.key),
      user_count: counts.users.get(r.id) ?? 0,
      position_count: counts.positions.get(r.id) ?? 0,
      created_at: r.created_at,
      updated_at: r.updated_at,
    };
  }
}
