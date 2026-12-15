import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In } from 'typeorm';
import {
  defaultRoleCodeForLevel,
  PERMISSION_ACTIONS,
  PERMISSION_MODULES,
  SYSTEM_ROLE_CODES,
  SYSTEM_ROLES,
} from '../common/constants/permission-catalog';
import { AuthSource, OrgUnitKind, PositionSource } from '../common/enums/user-management.enum';
import { generateTempPassword, hashPassword } from '../common/utils/password.util';
import { OrgUnit } from '../models/org-unit.entity';
import { Permission } from '../models/permission.entity';
import { Position } from '../models/position.entity';
import { Role } from '../models/role.entity';
import { UserPosition } from '../models/user-position.entity';
import { UserRef } from '../models/user-ref.entity';

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger('Seed');

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap() {
    await this.dataSource.transaction(async (m) => {
      await this.permissions(m);
      await this.roles(m);
      await this.firstAdmin(m);
      if (this.config.get<string>('SEED_DEMO') === 'true') await this.demo(m);
    });
  }

  private async permissions(m: EntityManager) {
    const existing = new Map((await m.find(Permission)).map((p) => [p.key, p]));
    let order = 0;
    for (const mod of PERMISSION_MODULES) {
      for (const action of mod.actions) {
        order++;
        const a = PERMISSION_ACTIONS.find((x) => x.key === action)!;
        const key = `${mod.key}:${action}`;
        const row = existing.get(key) ?? m.create(Permission, { key });
        Object.assign(row, {
          module: mod.key,
          action,
          module_name_lo: mod.name_lo,
          module_name_en: mod.name_en,
          action_name_lo: a.name_lo,
          action_name_en: a.name_en,
          is_system: true,
          sort_order: order,
        });
        await m.save(row);
      }
    }
  }

  private async roles(m: EntityManager) {
    const perms = await m.find(Permission);
    for (const seed of SYSTEM_ROLES) {
      let role = await m.findOne(Role, { where: { code: seed.code }, relations: { permissions: true } });
      if (!role) {
        role = m.create(Role, {
          code: seed.code,
          name: seed.name,
          description: seed.description,
          clearance: seed.clearance,
          mfa_required: seed.mfa_required,
          is_system: true,
          sort_order: seed.sort_order,
          permissions: perms.filter((p) => seed.permissions.includes(p.key)),
        });
        await m.save(role);
        this.logger.log(`Created system role ${seed.code}`);
        continue;
      }
      role.is_system = true;
      role.sort_order = seed.sort_order;
      if (seed.code === SYSTEM_ROLE_CODES.ADMIN) {
        const have = new Set((role.permissions ?? []).map((p) => p.key));
        const missing = perms.filter((p) => p.is_system && !have.has(p.key));
        if (missing.length) {
          role.permissions = [...(role.permissions ?? []), ...missing];
          this.logger.log(`Gave Admin ${missing.length} new permission(s)`);
        }
      }
      await m.save(role);
    }
  }

  private async firstAdmin(m: EntityManager) {
    if ((await m.count(UserRef, { withDeleted: true })) > 0) return;
    const admin = await m.findOneByOrFail(Role, { code: SYSTEM_ROLE_CODES.ADMIN });
    const email = (this.config.get<string>('ADMIN_EMAIL') ?? 'admin@apb.la').toLowerCase();
    const given = this.config.get<string>('ADMIN_PASSWORD');
    const password = given || generateTempPassword();
    await m.save(
      m.create(UserRef, {
        full_name: this.config.get<string>('ADMIN_NAME') ?? 'System Administrator',
        display_name: 'Admin',
        email,
        password_hash: await hashPassword(password),
        password_changed_at: new Date(),
        must_change_password: !given,
        auth_source: AuthSource.LOCAL,
        role_id: admin.id,
      }),
    );
    this.logger.warn(
      given
        ? `Created the first admin: ${email} (password from ADMIN_PASSWORD)`
        : `Created the first admin: ${email} / ${password}  <- temporary password, change it after signing in`,
    );
  }

  private async demo(m: EntityManager) {
    if ((await m.count(OrgUnit)) > 0) return;
    const roles = new Map((await m.find(Role, { where: { code: In(Object.values(SYSTEM_ROLE_CODES)) } })).map((r) => [r.code, r.id]));

    const units: [string, string | null, string | null, string, string, OrgUnitKind][] = [
      ['HQ', null, null, 'ສຳນັກງານໃຫຍ່', 'Head Office', OrgUnitKind.HQ],
      ['IT', 'HQ', null, 'ພະແນກໄອທີ', 'IT Department', OrgUnitKind.DEPARTMENT],
      ['FIN', 'HQ', null, 'ພະແນກການເງິນ', 'Finance Department', OrgUnitKind.DEPARTMENT],
      ['MC', 'HQ', null, 'ຄະນະອຳນວຍການ', 'Management Committee', OrgUnitKind.COMMITTEE],
      ['VTE', 'HQ', null, 'ສາຂາວຽງຈັນ', 'Vientiane Branch', OrgUnitKind.BRANCH],
      ['VTE-TL', 'VTE', 'VTE', 'ໜ່ວຍບໍລິການທາດຫຼວງ', 'That Luang Service Unit', OrgUnitKind.SERVICE_UNIT],
      ['SEC', 'HQ', null, 'ກອງເລຂາ', 'Secretariat Office', OrgUnitKind.DEPARTMENT],
    ];
    const unitId = new Map<string, number>();
    for (const [code, parent, numbering, lo, en, kind] of units) {
      const saved = await m.save(
        m.create(OrgUnit, {
          code,
          parent_id: parent ? unitId.get(parent)! : null,
          numbering_code: numbering,
          name_lo: lo,
          name_en: en,
          kind,
        }),
      );
      unitId.set(code, saved.id);
    }

    const seats: [string, string, string | null, string, number, boolean][] = [
      ['CEO', 'HQ', null, 'Chief Executive Officer', 1, true],
      ['CFO', 'HQ', 'CEO', 'Chief Financial Officer', 1, true],
      ['HIT', 'IT', 'CEO', 'Head of IT Department', 2, false],
      ['ITO', 'IT', 'HIT', 'IT Officer', 4, false],
      ['HFIN', 'FIN', 'CFO', 'Head of Finance Department', 2, false],
      ['SECO', 'SEC', 'CEO', 'Secretariat Officer', 4, false],
      ['MCC', 'MC', 'CEO', 'Chair of Management Committee', 1, false],
    ];
    const seatId = new Map<string, number>();
    for (const [code, unit, reports, title, level, cLevel] of seats) {
      const roleCode = defaultRoleCodeForLevel(level);
      const saved = await m.save(
        m.create(Position, {
          code,
          org_unit_id: unitId.get(unit)!,
          reports_to_position_id: reports ? seatId.get(reports)! : null,
          title,
          level,
          is_c_level: cLevel,
          role_id: roleCode ? (roles.get(roleCode) ?? null) : null,
        }),
      );
      seatId.set(code, saved.id);
    }

    const password = await hashPassword(this.config.get<string>('DEMO_PASSWORD') || 'Apb@2026');
    const people: [string, string, string, string][] = [
      ['101', 'Somchai Keomany', '+856 20 5551 0101', 'somchai.k@example.com'],
      ['102', 'Nok Vongsa', '+856 20 5551 0102', 'nok.v@example.com'],
      ['103', 'Vanida Phommachan', '+856 20 5551 0103', 'vanida.p@example.com'],
      ['104', 'Khamphou Sisouk', '+856 20 5551 0104', 'khamphou.s@example.com'],
      ['105', 'Anousone Inthavong', '+856 20 5551 0105', 'anousone.i@example.com'],
      ['106', 'Bounmy Douangdara', '+856 20 5551 0106', 'bounmy.d@example.com'],
    ];
    const userId = new Map<string, number>();
    for (const [code, name, phone, email] of people) {
      const saved = await m.save(
        m.create(UserRef, {
          employee_code: code,
          full_name: name,
          phone,
          email,
          password_hash: password,
          password_changed_at: new Date(),
          auth_source: AuthSource.LOCAL,
          synced_at: new Date(),
        }),
      );
      userId.set(code, saved.id);
    }

    const holdings: [string, string, string, boolean, PositionSource][] = [
      ['101', 'HIT', '2025-01-01', true, PositionSource.HRMS],
      ['102', 'ITO', '2024-03-01', true, PositionSource.HRMS],
      ['103', 'CFO', '2023-07-01', true, PositionSource.HRMS],
      ['104', 'CEO', '2022-01-01', true, PositionSource.HRMS],
      ['104', 'MCC', '2022-01-01', false, PositionSource.MANUAL],
      ['105', 'SECO', '2025-06-01', true, PositionSource.HRMS],
      ['106', 'HFIN', '2024-09-01', true, PositionSource.HRMS],
    ];
    for (const [user, seat, start, primary, source] of holdings) {
      await m.save(
        m.create(UserPosition, {
          user_id: userId.get(user)!,
          position_id: seatId.get(seat)!,
          start_date: start,
          is_primary: primary,
          is_acting: false,
          source,
        }),
      );
    }
    this.logger.log('Loaded the demo org chart, positions and 6 demo users (password from DEMO_PASSWORD, default Apb@2026)');
  }
}
