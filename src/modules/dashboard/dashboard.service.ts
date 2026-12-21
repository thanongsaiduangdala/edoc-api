import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { HELD_TODAY_SQL } from '../../models/user-position.entity';
import { ApprovalService } from '../approval/approval.service';
import { INVOLVED_SQL } from '../document/document.service';

export interface UnitRow {
  id: number;
  name_lo: string;
  pending: number;
  approved: number;
  over_7: number;
  avg_age: number;
  /** pending documents by age: 0-3, 4-7, 8-14, 15+ days */
  aging: number[];
}

@Injectable()
export class DashboardService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly approvals: ApprovalService,
  ) {}

  /**
   * Staff see their own work. Heads of a department or section also see counts for their unit;
   * the executive board and administrators see every unit. Units are counts only, never titles.
   */
  async summary(actor: AuthUser) {
    const seats: { level: number; org_unit_id: number }[] = await this.dataSource.query(
      `SELECT p.level, p.org_unit_id FROM user_position up JOIN position p ON p.id = up.position_id
       WHERE up.user_id = $1 AND p.is_active AND ${HELD_TODAY_SQL}`,
      [actor.id],
    );
    const all = actor.permissions.includes('system:read') || seats.some((s) => s.level <= 1);
    const unitIds = seats.filter((s) => s.level === 2 || s.level === 3).map((s) => s.org_unit_id);
    const [counts, own, units, recent] = await Promise.all([
      this.approvals.counts(actor),
      this.dataSource.query(
        `SELECT count(*) FILTER (WHERE status = 'in_approval')::int AS in_progress,
                count(*) FILTER (WHERE status = 'draft')::int AS drafts,
                count(*) FILTER (WHERE status = 'approved')::int AS approved
         FROM document WHERE created_by = $1`,
        [actor.id],
      ),
      all || unitIds.length ? this.units(all ? null : unitIds) : ([] as UnitRow[]),
      this.recent(actor),
    ]);
    return { scope: all ? 'all' : unitIds.length ? 'unit' : 'own', me: { ...counts, ...own[0] }, units, recent };
  }

  private units(ids: number[] | null): Promise<UnitRow[]> {
    return this.dataSource.query(
      `WITH x AS (
         SELECT org_unit_id, status, GREATEST(0, floor(extract(epoch FROM now() - submitted_at) / 86400)) AS age
         FROM document WHERE status IN ('in_approval','approved') AND ($1::int[] IS NULL OR org_unit_id = ANY($1))
       )
       SELECT ou.id, ou.name_lo,
         count(*) FILTER (WHERE x.status = 'in_approval')::int AS pending,
         count(*) FILTER (WHERE x.status = 'approved')::int AS approved,
         count(*) FILTER (WHERE x.status = 'in_approval' AND age > 7)::int AS over_7,
         COALESCE(round(avg(age) FILTER (WHERE x.status = 'in_approval')), 0)::int AS avg_age,
         ARRAY[count(*) FILTER (WHERE x.status = 'in_approval' AND age <= 3)::int,
               count(*) FILTER (WHERE x.status = 'in_approval' AND age BETWEEN 4 AND 7)::int,
               count(*) FILTER (WHERE x.status = 'in_approval' AND age BETWEEN 8 AND 14)::int,
               count(*) FILTER (WHERE x.status = 'in_approval' AND age >= 15)::int] AS aging
       FROM x JOIN org_unit ou ON ou.id = x.org_unit_id
       GROUP BY ou.id, ou.name_lo ORDER BY pending DESC, ou.name_lo`,
      [ids],
    );
  }

  /** ຕິດຕາມເອກະສານ: the latest activity on documents you are part of */
  private recent(actor: AuthUser) {
    return this.dataSource
      .createQueryBuilder()
      .select('e.id', 'id')
      .addSelect('e.kind', 'kind')
      .addSelect('e.user_name', 'user_name')
      .addSelect('e.target', 'target')
      .addSelect('e.created_at', 'created_at')
      .addSelect('d.id', 'document_id')
      .addSelect('d.title', 'title')
      .addSelect('d.doc_number', 'doc_number')
      .from('document_event', 'e')
      .innerJoin('document', 'd', 'd.id = e.document_id')
      .where(INVOLVED_SQL, { uid: actor.id })
      .orderBy('e.id', 'DESC')
      .limit(10)
      .getRawMany();
  }
}
