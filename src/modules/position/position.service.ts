import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Brackets, DataSource, EntityManager, In } from 'typeorm';
import { defaultRoleCodeForLevel } from '../../common/constants/permission-catalog';
import { assertCanGrantRoles, assertNotSelfAssign } from '../../common/guards/role-grant.rules';
import type { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { PositionSource, POSITION_LEVEL_LABELS } from '../../common/enums/user-management.enum';
import { paginate } from '../../common/interfaces/pagination.interface';
import { CreatePositionDto } from '../../dto/create-position.dto';
import { FindPositionsDto, SetPositionHolderDto, UpdatePositionDto } from '../../dto/update-position.dto';
import { OrgUnit } from '../../models/org-unit.entity';
import { Position } from '../../models/position.entity';
import { Role } from '../../models/role.entity';
import { UserPosition } from '../../models/user-position.entity';
import { AccessService } from '../../shared/access.service';
import { addDays, today } from '../../shared/functions/date';
import { HELD_TODAY_SQL, UserPositionService } from '../user-position/user-position.service';

export interface HolderView {
  user_position_id: number;
  user_id: number;
  full_name: string | null;
  display_name: string | null;
  email: string | null;
  start_date: string;
  end_date: string | null;
  is_primary: boolean;
  is_acting: boolean;
  source: PositionSource;
}

@Injectable()
export class PositionService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly access: AccessService,
    private readonly userPositions: UserPositionService,
  ) {}

  async findAll(q: FindPositionsDto) {
    const qb = this.baseQuery();
    if (q.org_unit_id) qb.andWhere('p.org_unit_id = :ou', { ou: q.org_unit_id });
    if (q.level !== undefined) qb.andWhere('p.level = :lv', { lv: q.level });
    if (q.role_id) qb.andWhere('p.role_id = :rid', { rid: q.role_id });
    if (q.is_active !== undefined) qb.andWhere('p.is_active = :act', { act: q.is_active });
    if (q.vacant !== undefined) {
      qb.andWhere(`${q.vacant ? 'NOT ' : ''}EXISTS (SELECT 1 FROM user_position up WHERE up.position_id = p.id AND ${HELD_TODAY_SQL})`);
    }
    if (q.search) {
      const s = `%${q.search}%`;
      qb.andWhere(
        new Brackets((w) =>
          w
            .where('p.title ILIKE :s', { s })
            .orWhere('p.code ILIKE :s', { s })
            .orWhere('ou.name_lo ILIKE :s', { s })
            .orWhere('ou.name_en ILIKE :s', { s }),
        ),
      );
    }
    qb.orderBy('p.level', q.sort === 'desc' ? 'DESC' : 'ASC').addOrderBy('p.code', 'ASC');
    const [rows, total] = await qb.skip((q.page - 1) * q.limit).take(q.limit).getManyAndCount();
    return paginate(await this.views(rows), total, q.page, q.limit);
  }

  async findOne(id: number) {
    const row = await this.baseQuery().where('p.id = :id', { id }).getOne();
    if (!row) throw new NotFoundException(`Position ${id} not found`);
    return (await this.views([row]))[0];
  }

  async forUnit(orgUnitId: number) {
    const rows = await this.baseQuery()
      .where('p.org_unit_id = :ou', { ou: orgUnitId })
      .orderBy('p.level', 'ASC')
      .addOrderBy('p.code', 'ASC')
      .getMany();
    return this.views(rows);
  }

  async holders(id: number, all = false): Promise<HolderView[]> {
    if (!(await this.dataSource.manager.existsBy(Position, { id }))) throw new NotFoundException(`Position ${id} not found`);
    return (await this.holderRows([id], all)).get(id) ?? [];
  }

  create(dto: CreatePositionDto, actor: AuthUser) {
    assertCanGrantRoles(actor, dto.role_id !== undefined && dto.role_id !== null, dto.level === 0);
    return this.dataSource.transaction(async (m) => {
      await this.assertUnit(m, dto.org_unit_id);
      await this.assertCodeFree(m, dto.code);
      if (dto.reports_to_position_id) await this.assertPosition(m, dto.reports_to_position_id);
      const roleId = dto.role_id !== undefined ? dto.role_id : await this.defaultRoleId(m, dto.level);
      if (roleId) await this.assertRole(m, roleId);
      const saved = await m.save(
        m.create(Position, {
          org_unit_id: dto.org_unit_id,
          code: dto.code,
          title: dto.title,
          level: dto.level,
          reports_to_position_id: dto.reports_to_position_id ?? null,
          is_c_level: dto.is_c_level ?? false,
          role_id: roleId ?? null,
          is_active: dto.is_active ?? true,
        }),
      );
      return saved.id;
    }).then((id) => this.findOne(id));
  }

  update(id: number, dto: UpdatePositionDto, actor: AuthUser) {
    assertCanGrantRoles(actor, dto.role_id !== undefined && dto.role_id !== null, dto.level === 0);
    return this.dataSource.transaction(async (m) => {
      const row = await m.findOne(Position, { where: { id } });
      if (!row) throw new NotFoundException(`Position ${id} not found`);
      if (dto.org_unit_id !== undefined) await this.assertUnit(m, dto.org_unit_id);
      if (dto.code !== undefined && dto.code !== row.code) await this.assertCodeFree(m, dto.code, id);
      if (dto.reports_to_position_id) await this.assertNoCycle(m, id, dto.reports_to_position_id);
      if (dto.role_id) await this.assertRole(m, dto.role_id);
      Object.assign(row, dto);
      await m.save(row);
      await this.access.assertRoleManagerRemains(m);
      return id;
    }).then(() => this.findOne(id));
  }

  remove(id: number) {
    return this.dataSource.transaction(async (m) => {
      const row = await m.findOne(Position, { where: { id } });
      if (!row) throw new NotFoundException(`Position ${id} not found`);
      const held = await m.count(UserPosition, { where: { position_id: id } });
      if (held) {
        throw new ConflictException(
          `Position ${row.code} has ${held} holder record(s). Deactivate it (is_active=false) to keep the history.`,
        );
      }
      const reports = await m.count(Position, { where: { reports_to_position_id: id } });
      if (reports) throw new ConflictException(`${reports} position(s) report to ${row.code}. Move them first.`);
      await m.delete(Position, { id });
      return { id, deleted: true };
    });
  }

  setHolder(id: number, dto: SetPositionHolderDto, actor: AuthUser) {
    assertNotSelfAssign(actor, dto.user_id);
    return this.dataSource.transaction(async (m) => {
      const position = await m.findOne(Position, { where: { id } });
      if (!position) throw new NotFoundException(`Position ${id} not found`);
      const start = dto.start_date ?? today();
      const acting = dto.is_acting ?? false;

      if (!acting) {
        const current = await m
          .createQueryBuilder(UserPosition, 'up')
          .where('up.position_id = :id', { id })
          .andWhere('up.is_acting = false')
          .andWhere('(up.end_date IS NULL OR up.end_date >= :start)', { start })
          .getMany();
        if (current.some((r) => r.user_id === dto.user_id && r.start_date <= start)) {
          throw new ConflictException(`User ${dto.user_id} already holds ${position.code}`);
        }
        for (const r of current) await this.userPositions.close(m, r, addDays(start, -1));
      }

      await this.userPositions.assign(m, {
        user_id: dto.user_id,
        position_id: id,
        start_date: start,
        end_date: dto.end_date ?? null,
        is_acting: acting,
        is_primary: dto.is_primary ?? !acting,
        source: PositionSource.MANUAL,
      });
      await this.access.assertRoleManagerRemains(m);
    }).then(() => this.findOne(id));
  }


  private baseQuery() {
    return this.dataSource.manager
      .createQueryBuilder(Position, 'p')
      .innerJoinAndSelect('p.org_unit', 'ou')
      .leftJoinAndSelect('p.role', 'r')
      .leftJoinAndSelect('p.reports_to', 'rt');
  }

  async views(rows: Position[]) {
    const holders = await this.holderRows(rows.map((r) => r.id), false);
    return rows.map((p) => ({
      id: p.id,
      code: p.code,
      title: p.title,
      level: p.level,
      level_label: POSITION_LEVEL_LABELS[p.level] ?? null,
      is_c_level: p.is_c_level,
      is_active: p.is_active,
      org_unit_id: p.org_unit_id,
      org_unit: p.org_unit
        ? { id: p.org_unit.id, code: p.org_unit.code, name_lo: p.org_unit.name_lo, name_en: p.org_unit.name_en, kind: p.org_unit.kind }
        : null,
      reports_to_position_id: p.reports_to_position_id,
      reports_to: p.reports_to ? { id: p.reports_to.id, code: p.reports_to.code, title: p.reports_to.title } : null,
      role_id: p.role_id,
      role: p.role ? { id: p.role.id, code: p.role.code, name: p.role.name } : null,
      holders: holders.get(p.id) ?? [],
      vacant: !(holders.get(p.id) ?? []).length,
      created_at: p.created_at,
      updated_at: p.updated_at,
    }));
  }

  private async holderRows(positionIds: number[], all: boolean): Promise<Map<number, HolderView[]>> {
    const map = new Map<number, HolderView[]>();
    if (!positionIds.length) return map;
    const qb = this.dataSource.manager
      .createQueryBuilder(UserPosition, 'up')
      .leftJoin('up.user', 'u')
      .addSelect(['u.id', 'u.full_name', 'u.display_name', 'u.email'])
      .withDeleted()
      .where('up.position_id IN (:...ids)', { ids: positionIds });
    if (!all) qb.andWhere(HELD_TODAY_SQL);
    const rows = await qb.orderBy('up.is_acting', 'ASC').addOrderBy('up.start_date', 'DESC').getMany();
    for (const r of rows) {
      const list = map.get(r.position_id) ?? [];
      list.push({
        user_position_id: r.id,
        user_id: r.user_id,
        full_name: r.user?.full_name ?? null,
        display_name: r.user?.display_name ?? null,
        email: r.user?.email ?? null,
        start_date: r.start_date,
        end_date: r.end_date,
        is_primary: r.is_primary,
        is_acting: r.is_acting,
        source: r.source,
      });
      map.set(r.position_id, list);
    }
    return map;
  }

  private async defaultRoleId(m: EntityManager, level: number): Promise<number | null> {
    const code = defaultRoleCodeForLevel(level);
    if (!code) return null;
    return (await m.findOne(Role, { where: { code } }))?.id ?? null;
  }

  private async assertUnit(m: EntityManager, id: number) {
    if (!(await m.existsBy(OrgUnit, { id }))) throw new NotFoundException(`Org unit ${id} not found`);
  }

  private async assertRole(m: EntityManager, id: number) {
    if (!(await m.existsBy(Role, { id }))) throw new NotFoundException(`Role ${id} not found`);
  }

  private async assertPosition(m: EntityManager, id: number) {
    if (!(await m.existsBy(Position, { id }))) throw new NotFoundException(`Position ${id} not found`);
  }

  private async assertCodeFree(m: EntityManager, code: string, exceptId?: number) {
    const other = await m.findOne(Position, { where: { code } });
    if (other && other.id !== exceptId) throw new ConflictException(`Position code ${code} is already used`);
  }

  private async assertNoCycle(m: EntityManager, id: number, newManagerId: number) {
    await this.assertPosition(m, newManagerId);
    const seen = new Set<number>();
    let cur: number | null = newManagerId;
    while (cur !== null) {
      if (cur === id) throw new ConflictException('reports_to_position_id would make a loop in the chain of command');
      if (seen.has(cur)) break;
      seen.add(cur);
      const next: Position | null = await m.findOne(Position, { where: { id: cur }, select: { id: true, reports_to_position_id: true } });
      cur = next?.reports_to_position_id ?? null;
    }
  }

  async idsByCode(m: EntityManager, codes: string[]) {
    if (!codes.length) return new Map<string, Position>();
    const rows = await m.find(Position, { where: { code: In(codes) } });
    return new Map(rows.map((r) => [r.code, r]));
  }
}

