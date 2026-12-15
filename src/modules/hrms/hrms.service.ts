import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DataSource, EntityManager, In } from 'typeorm';
import { defaultRoleCodeForLevel } from '../../common/constants/permission-catalog';
import { AuthSource, OrgUnitKind, PositionSource } from '../../common/enums/user-management.enum';
import { HrmsEmployeeDto, HrmsSyncDto } from '../../dto/hrms-sync.dto';
import { OrgUnit } from '../../models/org-unit.entity';
import { Position } from '../../models/position.entity';
import { Role } from '../../models/role.entity';
import { UserPosition } from '../../models/user-position.entity';
import { UserRef } from '../../models/user-ref.entity';
import { AccessService } from '../../shared/access.service';
import { addDays, today } from '../../shared/functions/date';
import { UserPositionService } from '../user-position/user-position.service';

export interface HrmsSyncResult {
  dry_run: boolean;
  started_at: string;
  finished_at?: string;
  org_units: { created: number; updated: number };
  positions: { created: number; updated: number };
  users: { created: number; updated: number; deactivated: number; reactivated: number; unchanged: number };
  assignments: { started: number; ended: number; acting_started: number; acting_ended: number };
  errors: { employee_code?: string; code?: string; message: string }[];
}

class DryRunRollback extends Error {}

@Injectable()
export class HrmsService {
  private readonly logger = new Logger('HRMS');
  private last: HrmsSyncResult | null = null;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly config: ConfigService,
    private readonly userPositions: UserPositionService,
    private readonly access: AccessService,
  ) {}

  status() {
    return {
      pull_configured: !!this.config.get<string>('HRMS_API_URL'),
      last_sync: this.last,
    };
  }

  async pull(dryRun = false) {
    const url = this.config.get<string>('HRMS_API_URL');
    if (!url) throw new ServiceUnavailableException('HRMS_API_URL is not set; push data to POST /hrms/sync instead');
    let body: unknown;
    try {
      const key = this.config.get<string>('HRMS_API_KEY');
      const res = await fetch(url, {
        headers: { Accept: 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      body = await res.json();
    } catch (err: any) {
      this.logger.error(`HRMS pull from ${url} failed: ${err?.message}`);
      throw new ServiceUnavailableException('HRMS is not reachable');
    }
    const dto = plainToInstance(HrmsSyncDto, body);
    const problems = await validate(dto, { whitelist: true });
    if (problems.length) {
      throw new ServiceUnavailableException(`HRMS sent data in an unexpected shape: ${problems.map((p) => p.property).join(', ')}`);
    }
    dto.dry_run = dryRun;
    return this.sync(dto);
  }

  async sync(dto: HrmsSyncDto): Promise<HrmsSyncResult> {
    if (dto.deactivate_missing && !dto.employees.length) {
      throw new BadRequestException('deactivate_missing with an empty employee list would deactivate every HRMS user');
    }
    const result: HrmsSyncResult = {
      dry_run: !!dto.dry_run,
      started_at: new Date().toISOString(),
      org_units: { created: 0, updated: 0 },
      positions: { created: 0, updated: 0 },
      users: { created: 0, updated: 0, deactivated: 0, reactivated: 0, unchanged: 0 },
      assignments: { started: 0, ended: 0, acting_started: 0, acting_ended: 0 },
      errors: [],
    };

    try {
      await this.dataSource.transaction(async (m) => {
        await this.syncUnits(m, dto, result);
        await this.syncPositions(m, dto, result);
        await this.syncEmployees(m, dto, result);
        await this.access.assertRoleManagerRemains(m);
        if (dto.dry_run) throw new DryRunRollback();
      });
    } catch (err) {
      if (!(err instanceof DryRunRollback)) throw err;
    }

    result.finished_at = new Date().toISOString();
    if (!dto.dry_run) this.last = result;
    this.logger.log(
      `${dto.dry_run ? 'Dry run' : 'Sync'}: users +${result.users.created} ~${result.users.updated} -${result.users.deactivated}, ` +
        `seats started ${result.assignments.started} ended ${result.assignments.ended}, errors ${result.errors.length}`,
    );
    return result;
  }


  private async syncUnits(m: EntityManager, dto: HrmsSyncDto, r: HrmsSyncResult) {
    const list = dto.org_units ?? [];
    if (!list.length) return;
    const codes = list.map((u) => u.code.toUpperCase());
    const existing = new Map((await m.find(OrgUnit, { where: { code: In(codes) } })).map((u) => [u.code, u]));

    for (const u of list) {
      const code = u.code.toUpperCase();
      const row = existing.get(code) ?? m.create(OrgUnit, { code });
      const isNew = !existing.has(code);
      Object.assign(row, { name_lo: u.name_lo, name_en: u.name_en ?? null, kind: u.kind, is_active: u.is_active ?? true });
      if (isNew) row.parent_id = null;
      existing.set(code, await m.save(row));
      if (isNew) r.org_units.created++;
      else r.org_units.updated++;
    }
    for (const u of list) {
      const row = existing.get(u.code.toUpperCase())!;
      let parentId: number | null = null;
      if (u.parent_code) {
        const parent = existing.get(u.parent_code.toUpperCase()) ?? (await m.findOne(OrgUnit, { where: { code: u.parent_code.toUpperCase() } }));
        if (!parent) {
          r.errors.push({ code: u.code, message: `Parent org unit ${u.parent_code} not found` });
          continue;
        }
        parentId = parent.id;
      } else if (u.kind !== OrgUnitKind.HQ) {
        r.errors.push({ code: u.code, message: `A ${u.kind} needs parent_code` });
        continue;
      }
      if (row.parent_id !== parentId) await m.update(OrgUnit, { id: row.id }, { parent_id: parentId });
    }
  }

  private async syncPositions(m: EntityManager, dto: HrmsSyncDto, r: HrmsSyncResult) {
    const list = dto.positions ?? [];
    if (!list.length) return;
    const roles = new Map((await m.find(Role)).map((x) => [x.code, x.id]));
    const units = new Map((await m.find(OrgUnit, { where: { code: In(list.map((p) => p.org_unit_code.toUpperCase())) } })).map((u) => [u.code, u.id]));
    const existing = new Map((await m.find(Position, { where: { code: In(list.map((p) => p.code.toUpperCase())) } })).map((p) => [p.code, p]));

    for (const p of list) {
      const code = p.code.toUpperCase();
      const unitId = units.get(p.org_unit_code.toUpperCase());
      if (!unitId) {
        r.errors.push({ code: p.code, message: `Org unit ${p.org_unit_code} not found` });
        continue;
      }
      const row = existing.get(code);
      if (row) {
        Object.assign(row, { org_unit_id: unitId, title: p.title, level: p.level, is_c_level: p.is_c_level ?? row.is_c_level, is_active: p.is_active ?? true });
        existing.set(code, await m.save(row));
        r.positions.updated++;
      } else {
        const roleCode = defaultRoleCodeForLevel(p.level);
        const saved = await m.save(
          m.create(Position, {
            code,
            org_unit_id: unitId,
            title: p.title,
            level: p.level,
            is_c_level: p.is_c_level ?? false,
            is_active: p.is_active ?? true,
            role_id: roleCode ? (roles.get(roleCode) ?? null) : null,
          }),
        );
        existing.set(code, saved);
        r.positions.created++;
      }
    }
    for (const p of list) {
      if (p.reports_to_code === undefined) continue;
      const row = existing.get(p.code.toUpperCase());
      if (!row) continue;
      let managerId: number | null = null;
      if (p.reports_to_code) {
        const manager = existing.get(p.reports_to_code.toUpperCase()) ?? (await m.findOne(Position, { where: { code: p.reports_to_code.toUpperCase() } }));
        if (!manager || manager.id === row.id) {
          r.errors.push({ code: p.code, message: `reports_to_code ${p.reports_to_code} not found` });
          continue;
        }
        managerId = manager.id;
      }
      if (row.reports_to_position_id !== managerId) await m.update(Position, { id: row.id }, { reports_to_position_id: managerId });
    }
  }

  private async syncEmployees(m: EntityManager, dto: HrmsSyncDto, r: HrmsSyncResult) {
    const day = today();
    const seen = new Set<number>();
    const allCodes = dto.employees.flatMap((e) => [e.position_code, ...(e.acting ?? []).map((a) => a.position_code)]).filter((c): c is string => !!c);
    const seats = new Map((await m.find(Position, { where: { code: In([...new Set(allCodes.map((c) => c.toUpperCase()))]) } })).map((p) => [p.code, p]));

    for (const e of dto.employees) {
      await m.query('SAVEPOINT hrms_employee');
      const counts = JSON.stringify([r.users, r.assignments]);
      try {
        const user = await this.upsertUser(m, e, r);
        seen.add(user.id);
        if (e.is_active !== false) {
          await this.syncMainSeat(m, user, e, seats, day, r);
          await this.syncActing(m, user, e, seats, day, r);
        }
        await m.query('RELEASE SAVEPOINT hrms_employee');
      } catch (err: any) {
        await m.query('ROLLBACK TO SAVEPOINT hrms_employee');
        const [users, assignments] = JSON.parse(counts);
        Object.assign(r.users, users);
        Object.assign(r.assignments, assignments);
        r.errors.push({ employee_code: e.employee_code, message: err?.detail ?? err?.message ?? String(err) });
      }
    }

    if (dto.deactivate_missing) {
      const missing = await m
        .createQueryBuilder(UserRef, 'u')
        .where('u.auth_source = :src', { src: AuthSource.HRMS })
        .andWhere('u.is_active = true')
        .andWhere(seen.size ? 'u.id NOT IN (:...ids)' : '1=1', { ids: [...seen] })
        .getMany();
      for (const u of missing) {
        await this.deactivate(m, u.id, day);
        r.users.deactivated++;
      }
    }
  }

  private async upsertUser(m: EntityManager, e: HrmsEmployeeDto, r: HrmsSyncResult): Promise<UserRef> {
    const email = e.email?.trim().toLowerCase() || null;
    let user = await m.findOne(UserRef, { where: { employee_code: e.employee_code } });
    if (!user && email) {
      user = await m.createQueryBuilder(UserRef, 'u').where('lower(u.email) = :e', { e: email }).getOne();
      if (user?.employee_code && user.employee_code !== e.employee_code) {
        throw new Error(`Email ${email} belongs to employee ${user.employee_code}`);
      }
    }
    if (email) {
      const other = await m.createQueryBuilder(UserRef, 'u').where('lower(u.email) = :e', { e: email }).getOne();
      if (other && other.id !== user?.id) throw new Error(`Email ${email} is already used by user ${other.id}`);
    }

    const active = e.is_active ?? true;
    if (!user) {
      user = await m.save(
        m.create(UserRef, {
          employee_code: e.employee_code,
          full_name: e.full_name,
          display_name: e.display_name ?? null,
          email,
          phone: e.phone ?? null,
          auth_source: AuthSource.HRMS,
          is_active: active,
          synced_at: new Date(),
        }),
      );
      r.users.created++;
      return user;
    }

    const before = JSON.stringify([user.employee_code, user.full_name, user.display_name, user.email, user.phone]);
    Object.assign(user, {
      employee_code: e.employee_code,
      full_name: e.full_name,
      display_name: e.display_name ?? user.display_name,
      email: email ?? user.email,
      phone: e.phone ?? user.phone,
      synced_at: new Date(),
    });
    const changed = before !== JSON.stringify([user.employee_code, user.full_name, user.display_name, user.email, user.phone]);
    await m.save(user);

    if (!active && user.is_active) {
      await this.deactivate(m, user.id, today());
      r.users.deactivated++;
    } else if (active && !user.is_active && user.auth_source === AuthSource.HRMS) {
      await m.update(UserRef, { id: user.id }, { is_active: true });
      r.users.reactivated++;
    } else if (changed) {
      r.users.updated++;
    } else {
      r.users.unchanged++;
    }
    return user;
  }

  private async syncMainSeat(m: EntityManager, user: UserRef, e: HrmsEmployeeDto, seats: Map<string, Position>, day: string, r: HrmsSyncResult) {
    if (e.position_code === undefined) return;
    const current = await m
      .createQueryBuilder(UserPosition, 'up')
      .where('up.user_id = :uid AND up.is_acting = false AND up.source = :src', { uid: user.id, src: PositionSource.HRMS })
      .andWhere('(up.end_date IS NULL OR up.end_date >= :day)', { day })
      .getMany();

    const target = e.position_code ? seats.get(e.position_code.toUpperCase()) : null;
    if (e.position_code && !target) throw new Error(`Position ${e.position_code} not found`);
    if (target && current.some((c) => c.position_id === target.id)) return;

    const start = e.position_start_date ?? day;
    for (const c of current) {
      await this.userPositions.close(m, c, addDays(start, -1));
      r.assignments.ended++;
    }
    if (target) {
      await this.userPositions.assign(m, {
        user_id: user.id,
        position_id: target.id,
        start_date: start,
        is_primary: true,
        source: PositionSource.HRMS,
      });
      r.assignments.started++;
    }
  }

  private async syncActing(m: EntityManager, user: UserRef, e: HrmsEmployeeDto, seats: Map<string, Position>, day: string, r: HrmsSyncResult) {
    if (e.acting === undefined) return;
    const current = await m
      .createQueryBuilder(UserPosition, 'up')
      .where('up.user_id = :uid AND up.is_acting = true AND up.source = :src', { uid: user.id, src: PositionSource.HRMS })
      .andWhere('(up.end_date IS NULL OR up.end_date >= :day)', { day })
      .getMany();

    const wanted = new Map<number, { start: string; end: string | null }>();
    for (const a of e.acting) {
      const seat = seats.get(a.position_code.toUpperCase());
      if (!seat) throw new Error(`Acting position ${a.position_code} not found`);
      wanted.set(seat.id, { start: a.start_date ?? day, end: a.end_date ?? null });
    }
    for (const c of current) {
      if (wanted.has(c.position_id)) {
        const w = wanted.get(c.position_id)!;
        if (c.end_date !== w.end) await m.update(UserPosition, { id: c.id }, { end_date: w.end });
        wanted.delete(c.position_id);
      } else {
        await this.userPositions.close(m, c, addDays(day, -1));
        r.assignments.acting_ended++;
      }
    }
    for (const [positionId, w] of wanted) {
      await this.userPositions.assign(m, {
        user_id: user.id,
        position_id: positionId,
        start_date: w.start,
        end_date: w.end,
        is_acting: true,
        is_primary: false,
        source: PositionSource.HRMS,
      });
      r.assignments.acting_started++;
    }
  }

  private async deactivate(m: EntityManager, userId: number, day: string) {
    await m.update(UserRef, { id: userId }, { is_active: false });
    await m.increment(UserRef, { id: userId }, 'token_version', 1);
    await this.userPositions.closeAllForUser(m, userId, addDays(day, -1));
  }
}
