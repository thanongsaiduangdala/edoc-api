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
import { AmountMode } from '../common/enums/document-status.enum';
import { Secrecy } from '../common/enums/secrecy.enum';
import { ApprovalRuleService } from '../modules/approval-rule/approval-rule.service';
import { ApprovalRule } from '../models/approval-rule.entity';
import { DocumentType } from '../models/document-type.entity';
import { OrgUnit } from '../models/org-unit.entity';
import { Permission } from '../models/permission.entity';
import { Position } from '../models/position.entity';
import { Role } from '../models/role.entity';
import { UserPosition } from '../models/user-position.entity';
import { Template, type TemplateField } from '../models/template.entity';
import { UserRef } from '../models/user-ref.entity';

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger('Seed');

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly config: ConfigService,
    private readonly rules: ApprovalRuleService,
  ) {}

  async onApplicationBootstrap() {
    await this.dataSource.transaction(async (m) => {
      await this.permissions(m);
      await this.roles(m);
      await this.firstAdmin(m);
      await this.documentTypes(m);
      if (this.config.get<string>('SEED_DEMO') === 'true') {
        await this.demo(m);
        await this.moreDemoPeople(m);
      }
      await this.defaultChains(m);
    });
  }

  /** Default approval chain of the four forms, as in the prototype. Only while no chain exists at all. */
  private async defaultChains(m: EntityManager) {
    if ((await m.count(ApprovalRule)) > 0) return;
    const ceo = await m.findOne(Position, { where: { code: 'CEO', is_active: true } });
    const board = ceo ? [{ position_ids: [ceo.id] }] : [];
    const chains: Record<string, { own_level?: number; position_ids?: number[] }[]> = {
      MEMO: [{ own_level: 3 }, { own_level: 2 }],
      PROP: [{ own_level: 3 }, { own_level: 2 }, ...board],
      ORD: [{ own_level: 2 }, ...board],
      NOTI: [{ own_level: 2 }],
    };
    let n = 0;
    for (const type of await m.find(DocumentType, { where: { code: In(Object.keys(chains)) } })) {
      await this.rules.setChain(m, type, chains[type.code]);
      n++;
    }
    if (n) this.logger.log(`Created the default approval chain of ${n} forms`);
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


  /** The four forms (ແບບຟອມ) of the prototype, with its template text (TPL). Only into an empty table. */
  private async documentTypes(m: EntityManager) {
    if ((await m.count(DocumentType)) > 0) return;
    const merge = (keys: string[]): TemplateField[] => keys.map((k) => ({ key: k, label: k, kind: 'merge' as const }));
    const types: {
      code: string;
      name_lo: string;
      name_en: string;
      number_format: string | null;
      secrecy: Secrecy;
      amount_mode: AmountMode;
      retention_years: number | null;
      is_permanent?: boolean;
      body: string;
      fields: string[];
    }[] = [
      {
        code: 'MEMO',
        name_lo: 'ບັນທຶກຂໍ້ຄວາມ',
        name_en: 'Memo',
        number_format: null,
        secrecy: Secrecy.INTERNAL,
        amount_mode: AmountMode.NO,
        retention_years: 5,
        body: '',
        fields: [],
      },
      {
        code: 'PROP',
        name_lo: 'ບົດສະເໜີ',
        name_en: 'Proposal',
        number_format: null,
        secrecy: Secrecy.INTERNAL,
        amount_mode: AmountMode.SOMETIMES,
        retention_years: 7,
        body: 'ບົດສະເໜີ\nຜູ້ສະເໜີ: {User_Name} ({Position}) · {Department}\nວັນທີ: {Current_Date}\n\n1. ເຫດຜົນ ແລະ ຄວາມຈຳເປັນ\n\n2. ງົບປະມານທີ່ຕ້ອງການ\n\n3. ຂໍ້ສະເໜີ\n',
        fields: ['User_Name', 'Position', 'Department', 'Current_Date'],
      },
      {
        code: 'ORD',
        name_lo: 'ຄຳສັ່ງ',
        name_en: 'Order',
        number_format: 'APB/{unit}-DEC/{year}/{seq}',
        secrecy: Secrecy.INTERNAL,
        amount_mode: AmountMode.NO,
        retention_years: null,
        is_permanent: true,
        body: 'ຄຳສັ່ງ\nອອກໂດຍ: {Position} · {Department}\nວັນທີ: {Current_Date}\n\nມາດຕາ 1:\nມາດຕາ 2:\nຄຳສັ່ງນີ້ມີຜົນບັງຄັບໃຊ້ນັບແຕ່ວັນລົງລາຍເຊັນ.',
        fields: ['Position', 'Department', 'Current_Date'],
      },
      {
        code: 'NOTI',
        name_lo: 'ແຈ້ງການ',
        name_en: 'Notice',
        number_format: null,
        secrecy: Secrecy.PUBLIC,
        amount_mode: AmountMode.NO,
        retention_years: 3,
        body: 'ແຈ້ງການ\nຈາກ: {Department} · {User_Name}\nວັນທີ: {Current_Date}\n\nຂໍແຈ້ງໃຫ້ທຸກພະແນກຊາບວ່າ \n',
        fields: ['Department', 'User_Name', 'Current_Date'],
      },
    ];
    for (const t of types) {
      const saved = await m.save(
        m.create(DocumentType, {
          code: t.code,
          name_lo: t.name_lo,
          name_en: t.name_en,
          category: 'General',
          number_format: t.number_format,
          secrecy: t.secrecy,
          amount_mode: t.amount_mode,
          retention_years: t.retention_years,
          is_permanent: t.is_permanent ?? false,
        }),
      );
      await m.save(m.create(Template, { document_type_id: saved.id, version: 1, body: t.body, fields: merge(t.fields), is_active: true }));
    }
    this.logger.log('Created 4 document types with templates (MEMO, PROP, ORD, NOTI)');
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

  /** 12 more demo people (from the prototype's list), added once, also to a database that already has the first six */
  private async moreDemoPeople(m: EntityManager) {
    const hq = await m.findOne(OrgUnit, { where: { code: 'HQ' } });
    // [employee code, name, email, unit, position code, title, level, code of the seat it reports to]
    const people: [string, string, string, string, string, string, number, string][] = [
      ['107', 'Phet Inthavong', 'phet.i@example.com', 'IT', 'ITS1', 'Head of IT Infrastructure Section', 3, 'HIT'],
      ['108', 'Nilandone Insiri', 'nilandone.i@example.com', 'IT', 'ITS2', 'Head of Banking Systems Section', 3, 'HIT'],
      ['109', 'Kham Sipaseuth', 'kham.s@example.com', 'FIN', 'FINS1', 'Head of Accounting Section', 3, 'HFIN'],
      ['110', 'Vilay Sihalath', 'vilay.s@example.com', 'LEG', 'HLEG', 'Head of Legal Department', 2, 'CEO'],
      ['111', 'Dao Manivong', 'dao.m@example.com', 'LEG', 'LEGS1', 'Head of Contracts Section', 3, 'HLEG'],
      ['112', 'Noy Phommachanh', 'noy.p@example.com', 'OPS', 'HOPS', 'Head of Operations Department', 2, 'CEO'],
      ['113', 'Anou Phonsavanh', 'anou.p@example.com', 'OPS', 'OPSS1', 'Head of Payments Section', 3, 'HOPS'],
      ['114', 'Sengdao Vongxay', 'sengdao.v@example.com', 'VTE', 'HVTE', 'Vientiane Branch Manager', 2, 'CEO'],
      ['115', 'Sida Chanthavong', 'sida.c@example.com', 'SEC', 'HSEC', 'Head of Secretariat', 2, 'CEO'],
      ['116', 'Souksavanh Phommavong', 'souksavanh.p@example.com', 'FIN', 'FINO', 'Finance Officer', 4, 'HFIN'],
      ['117', 'Malee Chanthala', 'malee.c@example.com', 'LEG', 'LEGO', 'Legal Officer', 4, 'HLEG'],
      ['118', 'Xay Silavong', 'xay.s@example.com', 'OPS', 'OPSO', 'Operations Officer', 4, 'HOPS'],
    ];
    const known = await m.exists(UserRef, {
      where: [{ email: In(people.map((p) => p[2])) }, { employee_code: In(people.map((p) => p[0])) }],
      withDeleted: true,
    });
    if (!hq || known || (await m.existsBy(Position, { code: In(people.map((p) => p[4])) }))) return;

    for (const [code, name_lo, name_en] of [
      ['LEG', 'ພະແນກກົດໝາຍ', 'Legal Department'],
      ['OPS', 'ພະແນກປະຕິບັດງານ', 'Operations Department'],
    ]) {
      if (!(await m.existsBy(OrgUnit, { code }))) await m.save(m.create(OrgUnit, { code, parent_id: hq.id, name_lo, name_en, kind: OrgUnitKind.DEPARTMENT }));
    }
    const units = new Map((await m.find(OrgUnit)).map((u) => [u.code, u.id]));
    const seats = new Map((await m.find(Position)).map((p) => [p.code, p.id]));
    const roles = new Map((await m.find(Role)).map((r) => [r.code, r.id]));
    const password_hash = await hashPassword(this.config.get<string>('DEMO_PASSWORD') || 'Apb@2026');
    for (const [employee_code, full_name, email, unit, code, title, level, reports] of people) {
      if (!units.has(unit)) continue;
      const seat = await m.save(
        m.create(Position, {
          code,
          org_unit_id: units.get(unit)!,
          reports_to_position_id: seats.get(reports) ?? null,
          title,
          level,
          is_c_level: false,
          role_id: roles.get(defaultRoleCodeForLevel(level) ?? '') ?? null,
        }),
      );
      seats.set(code, seat.id);
      const user = await m.save(
        m.create(UserRef, {
          employee_code,
          full_name,
          phone: `+856 20 5551 0${employee_code}`,
          email,
          password_hash,
          password_changed_at: new Date(),
          auth_source: AuthSource.LOCAL,
          synced_at: new Date(),
        }),
      );
      await m.save(
        m.create(UserPosition, { user_id: user.id, position_id: seat.id, start_date: '2025-01-01', is_primary: true, is_acting: false, source: PositionSource.HRMS }),
      );
    }
    this.logger.log(`Added ${people.length} more demo people`);
  }
}
