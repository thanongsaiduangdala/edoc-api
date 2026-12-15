import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Brackets, DataSource, EntityManager } from 'typeorm';
import { OrgUnitKind } from '../../common/enums/user-management.enum';
import type { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { paginate } from '../../common/interfaces/pagination.interface';
import { CreateOrgUnitDto } from '../../dto/create-org-unit.dto';
import { CreateUnitPositionDto } from '../../dto/create-position.dto';
import { FindOrgUnitsDto, UpdateOrgUnitDto } from '../../dto/update-org-unit.dto';
import { OrgUnit } from '../../models/org-unit.entity';
import { Position } from '../../models/position.entity';
import { PositionService } from '../position/position.service';

const ALLOWED_PARENTS: Record<OrgUnitKind, OrgUnitKind[] | null> = {
  [OrgUnitKind.HQ]: null,
  [OrgUnitKind.DEPARTMENT]: [OrgUnitKind.HQ],
  [OrgUnitKind.COMMITTEE]: [OrgUnitKind.HQ],
  [OrgUnitKind.BRANCH]: [OrgUnitKind.HQ],
  [OrgUnitKind.SECTION]: [OrgUnitKind.DEPARTMENT, OrgUnitKind.BRANCH],
  [OrgUnitKind.SERVICE_UNIT]: [OrgUnitKind.BRANCH],
};

export interface OrgTreeNode {
  id: number;
  code: string;
  numbering_code: string | null;
  name_lo: string;
  name_en: string | null;
  kind: OrgUnitKind;
  is_active: boolean;
  position_count: number;
  positions?: unknown[];
  children: OrgTreeNode[];
}

@Injectable()
export class OrgUnitService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly positions: PositionService,
  ) {}

  async findAll(q: FindOrgUnitsDto) {
    const qb = this.dataSource.manager
      .createQueryBuilder(OrgUnit, 'ou')
      .leftJoin('ou.parent', 'parent')
      .addSelect(['parent.id', 'parent.code', 'parent.name_lo', 'parent.name_en']);
    if (q.kind) qb.andWhere('ou.kind = :kind', { kind: q.kind });
    if (q.parent_id) qb.andWhere('ou.parent_id = :pid', { pid: q.parent_id });
    if (q.is_active !== undefined) qb.andWhere('ou.is_active = :act', { act: q.is_active });
    if (q.search) {
      const s = `%${q.search}%`;
      qb.andWhere(
        new Brackets((w) =>
          w.where('ou.code ILIKE :s', { s }).orWhere('ou.name_lo ILIKE :s', { s }).orWhere('ou.name_en ILIKE :s', { s }),
        ),
      );
    }
    qb.orderBy('ou.code', q.sort === 'desc' ? 'DESC' : 'ASC');
    const [items, total] = await qb.skip((q.page - 1) * q.limit).take(q.limit).getManyAndCount();
    const counts = await this.counts(items.map((u) => u.id));
    return paginate(
      items.map((u) => ({ ...u, position_count: counts.positions.get(u.id) ?? 0, child_count: counts.children.get(u.id) ?? 0 })),
      total,
      q.page,
      q.limit,
    );
  }

  private async counts(ids: number[]) {
    const positions = new Map<number, number>();
    const children = new Map<number, number>();
    if (ids.length) {
      const p: { id: number; n: string }[] = await this.dataSource.query(
        `SELECT org_unit_id AS id, count(*) AS n FROM position WHERE org_unit_id = ANY($1) GROUP BY org_unit_id`,
        [ids],
      );
      const c: { id: number; n: string }[] = await this.dataSource.query(
        `SELECT parent_id AS id, count(*) AS n FROM org_unit WHERE parent_id = ANY($1) GROUP BY parent_id`,
        [ids],
      );
      p.forEach((r) => positions.set(Number(r.id), Number(r.n)));
      c.forEach((r) => children.set(Number(r.id), Number(r.n)));
    }
    return { positions, children };
  }

  async tree(includePositions = false, includeInactive = true): Promise<OrgTreeNode[]> {
    const units = await this.dataSource.manager
      .createQueryBuilder(OrgUnit, 'ou')
      .where(includeInactive ? '1=1' : 'ou.is_active = true')
      .orderBy('ou.code', 'ASC')
      .getMany();
    const counts = await this.counts(units.map((u) => u.id));

    let byUnit = new Map<number, unknown[]>();
    if (includePositions) {
      const rows = await this.dataSource.manager
        .createQueryBuilder(Position, 'p')
        .innerJoinAndSelect('p.org_unit', 'ou')
        .leftJoinAndSelect('p.role', 'r')
        .leftJoinAndSelect('p.reports_to', 'rt')
        .orderBy('p.level', 'ASC')
        .addOrderBy('p.code', 'ASC')
        .getMany();
      const views = await this.positions.views(rows);
      byUnit = new Map();
      views.forEach((v) => byUnit.set(v.org_unit_id, [...(byUnit.get(v.org_unit_id) ?? []), v]));
    }

    const nodes = new Map<number, OrgTreeNode>();
    for (const u of units) {
      nodes.set(u.id, {
        id: u.id,
        code: u.code,
        numbering_code: u.numbering_code,
        name_lo: u.name_lo,
        name_en: u.name_en,
        kind: u.kind,
        is_active: u.is_active,
        position_count: counts.positions.get(u.id) ?? 0,
        ...(includePositions ? { positions: byUnit.get(u.id) ?? [] } : {}),
        children: [],
      });
    }
    const roots: OrgTreeNode[] = [];
    for (const u of units) {
      const node = nodes.get(u.id)!;
      const parent = u.parent_id ? nodes.get(u.parent_id) : undefined;
      if (parent) parent.children.push(node);
      else roots.push(node);
    }
    return roots;
  }

  async findOne(id: number) {
    const unit = await this.dataSource.manager.findOne(OrgUnit, {
      where: { id },
      relations: { parent: true, children: true },
    });
    if (!unit) throw new NotFoundException(`Org unit ${id} not found`);
    return { ...unit, positions: await this.positions.forUnit(id) };
  }

  create(dto: CreateOrgUnitDto) {
    return this.dataSource.transaction(async (m) => {
      await this.assertCodesFree(m, dto.code, dto.numbering_code ?? null);
      const parent = dto.parent_id ? await this.mustFind(m, dto.parent_id) : null;
      this.assertKindFits(dto.kind, parent);
      const saved = await m.save(
        m.create(OrgUnit, {
          parent_id: parent?.id ?? null,
          code: dto.code,
          numbering_code: dto.numbering_code ?? null,
          name_lo: dto.name_lo,
          name_en: dto.name_en ?? null,
          kind: dto.kind,
          is_active: dto.is_active ?? true,
        }),
      );
      return saved.id;
    }).then((id) => this.findOne(id));
  }

  update(id: number, dto: UpdateOrgUnitDto) {
    return this.dataSource.transaction(async (m) => {
      const unit = await this.mustFind(m, id);
      if (dto.code !== undefined || dto.numbering_code !== undefined) {
        await this.assertCodesFree(
          m,
          dto.code !== undefined && dto.code !== unit.code ? dto.code : null,
          dto.numbering_code !== undefined && dto.numbering_code !== unit.numbering_code ? dto.numbering_code : null,
          id,
        );
      }
      const parentId = dto.parent_id !== undefined ? dto.parent_id : unit.parent_id;
      const kind = dto.kind ?? unit.kind;
      if (parentId !== null && parentId !== undefined) await this.assertNoCycle(m, id, parentId);
      const parent = parentId ? await this.mustFind(m, parentId) : null;
      this.assertKindFits(kind, parent);
      if (kind !== unit.kind) {
        const children = await m.find(OrgUnit, { where: { parent_id: id } });
        for (const c of children) this.assertKindFits(c.kind, { ...unit, kind } as OrgUnit);
      }
      Object.assign(unit, dto, { parent_id: parentId ?? null, kind });
      delete (unit as any).parent;
      await m.save(unit);
      return id;
    }).then(() => this.findOne(id));
  }

  remove(id: number) {
    return this.dataSource.transaction(async (m) => {
      const unit = await this.mustFind(m, id);
      const children = await m.count(OrgUnit, { where: { parent_id: id } });
      if (children) throw new ConflictException(`${unit.code} has ${children} sub-unit(s). Move or delete them first.`);
      const seats = await m.count(Position, { where: { org_unit_id: id } });
      if (seats) {
        throw new ConflictException(`${unit.code} has ${seats} position(s). Delete or move them, or deactivate the unit.`);
      }
      await m.delete(OrgUnit, { id });
      return { id, deleted: true };
    });
  }

  positionsOf(id: number) {
    return this.mustFind(this.dataSource.manager, id).then(() => this.positions.forUnit(id));
  }

  addPosition(id: number, dto: CreateUnitPositionDto, actor: AuthUser) {
    return this.positions.create({ ...dto, org_unit_id: id }, actor);
  }


  private async mustFind(m: EntityManager, id: number) {
    const unit = await m.findOne(OrgUnit, { where: { id } });
    if (!unit) throw new NotFoundException(`Org unit ${id} not found`);
    return unit;
  }

  private assertKindFits(kind: OrgUnitKind, parent: OrgUnit | null) {
    const allowed = ALLOWED_PARENTS[kind];
    if (allowed === null) {
      if (parent) throw new BadRequestException('Head office (hq) cannot have a parent');
      return;
    }
    if (!parent) throw new BadRequestException(`A ${kind} needs a parent unit (${allowed.join(' or ')})`);
    if (!allowed.includes(parent.kind)) {
      throw new BadRequestException(`A ${kind} must sit under ${allowed.join(' or ')}, not under ${parent.kind} ${parent.code}`);
    }
  }

  private async assertNoCycle(m: EntityManager, id: number, newParentId: number) {
    const seen = new Set<number>();
    let cur: number | null = newParentId;
    while (cur !== null) {
      if (cur === id) throw new ConflictException('parent_id would make a loop in the org tree');
      if (seen.has(cur)) break;
      seen.add(cur);
      const next: OrgUnit | null = await m.findOne(OrgUnit, { where: { id: cur }, select: { id: true, parent_id: true } });
      if (!next) throw new NotFoundException(`Org unit ${cur} not found`);
      cur = next.parent_id;
    }
  }

  private async assertCodesFree(m: EntityManager, code: string | null, numberingCode: string | null, exceptId?: number) {
    for (const [field, value] of [
      ['code', code],
      ['numbering_code', numberingCode],
    ] as const) {
      if (!value) continue;
      const other = await m.findOne(OrgUnit, { where: { [field]: value } });
      if (other && other.id !== exceptId) throw new ConflictException(`Org unit ${field} ${value} is already used by ${other.code}`);
    }
  }
}
