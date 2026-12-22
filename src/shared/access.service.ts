import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { ROLE_MANAGER_PERMISSION } from '../common/constants/permission-catalog';
import type { AuthUser } from '../common/interfaces/jwt-payload.interface';
import { Role } from '../models/role.entity';
import { UserRef } from '../models/user-ref.entity';

@Injectable()
export class AccessService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async effectiveRoleIds(userIds: number[], manager?: EntityManager): Promise<Map<number, number | null>> {
    const map = new Map<number, number | null>();
    if (!userIds.length) return map;
    const rows: { id: number; role_id: number | null }[] = await UserRef.selectEffectiveRole(
      (manager ?? this.dataSource.manager).createQueryBuilder(UserRef, 'u'),
    )
      .where('u.id IN (:...ids)', { ids: userIds })
      .withDeleted()
      .getRawMany();
    rows.forEach((r) => map.set(Number(r.id), r.role_id == null ? null : Number(r.role_id)));
    return map;
  }

  async effectiveRole(userId: number, manager?: EntityManager): Promise<Role | null> {
    const roleId = (await this.effectiveRoleIds([userId], manager)).get(userId);
    if (!roleId) return null;
    return (manager ?? this.dataSource.manager).findOne(Role, {
      where: { id: roleId },
      relations: { permissions: true },
    });
  }

  async loadForRequest(userId: number): Promise<{ user: UserRef; auth: AuthUser } | null> {
    const user = await this.dataSource
      .getRepository(UserRef)
      .createQueryBuilder('u')
      .addSelect('u.token_version')
      .where('u.id = :id', { id: userId })
      .getOne();
    if (!user) return null;
    const role = await this.effectiveRole(user.id);
    return { user, auth: this.toAuthUser(user, role) };
  }

  toAuthUser(user: UserRef, role: Role | null): AuthUser {
    return {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      role_id: role?.id ?? null,
      role_code: role?.code ?? null,
      permissions: (role?.permissions ?? []).map((p) => p.key).sort(),
      clearance: role?.clearance ?? 0,
    };
  }

  async countRoleManagers(manager?: EntityManager): Promise<number> {
    return UserRef.whereActiveUnlockedWithPermission((manager ?? this.dataSource.manager).createQueryBuilder(UserRef, 'u'), ROLE_MANAGER_PERMISSION).getCount();
  }

  async assertRoleManagerRemains(manager: EntityManager): Promise<void> {
    if ((await this.countRoleManagers(manager)) === 0) {
      throw new ConflictException(
        `At least one active user must keep the "${ROLE_MANAGER_PERMISSION}" permission (ຕ້ອງມີຢ່າງໜ້ອຍ 1 ຄົນທີ່ຈັດການບົດບາດໄດ້)`,
      );
    }
  }
}
