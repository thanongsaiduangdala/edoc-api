import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { StepMode } from '../../common/enums/document-status.enum';
import { CreateApprovalRuleDto } from '../../dto/create-approval-rule.dto';
import { RuleStepDto } from '../../dto/create-approval-rule-step.dto';
import { UpdateApprovalRuleDto } from '../../dto/update-approval-rule.dto';
import { ApprovalRuleStep, TargetKind } from '../../models/approval-rule-step.entity';
import { ApprovalRule } from '../../models/approval-rule.entity';
import { DocumentType } from '../../models/document-type.entity';
import { OrgUnit } from '../../models/org-unit.entity';
import { Position } from '../../models/position.entity';

export const TARGET_KIND_LABELS: Record<TargetKind, string> = {
  [TargetKind.POSITION]: 'ຕຳແໜ່ງທີ່ກຳນົດ',
  [TargetKind.UNIT_HEAD]: 'ຫົວໜ້າຂອງພະແນກທີ່ສ້າງ',
  [TargetKind.LEVEL_UP]: 'ຂັ້ນເທິງຕໍ່ໄປ',
  [TargetKind.COMMITTEE]: 'ຄະນະກຳມະການ',
};

/** One step of a form's default chain */
export interface ChainStep {
  /** Head of the creator's own unit at this level (2 = department, 3 = unit or section) */
  own_level?: number;
  /** Named seats. More than one makes a group step: any one of them may approve */
  position_ids?: number[];
}

export interface UnitRef {
  id: number;
  code: string;
  name_lo: string;
}
export interface SeatRef {
  id: number;
  code: string;
  title: string;
  level: number;
  org_unit: UnitRef | null;
}

@Injectable()
export class ApprovalRuleService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  // ---------------------------------------------------------------- admin

  async findAll(search?: string) {
    const m = this.dataSource.manager;
    const rules = await m.find(ApprovalRule, {
      relations: { steps: true, document_type: true, org_unit: true },
      order: { priority: 'DESC', code: 'ASC' },
    });
    const lookup = await this.lookup(m, rules);
    const words = (search ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    return rules
      .map((r) => this.view(r, lookup))
      .filter((v) => {
        if (!words.length) return true;
        const text = [v.code, v.name, v.document_type?.name_lo, v.org_unit?.name_lo, ...v.steps.map((s) => s.label)].join(' ').toLowerCase();
        return words.every((w) => text.includes(w));
      });
  }

  async findOne(id: number, m: EntityManager = this.dataSource.manager) {
    const rule = await m.findOne(ApprovalRule, { where: { id }, relations: { steps: true, document_type: true, org_unit: true } });
    if (!rule) throw new NotFoundException(`Approval rule ${id} not found`);
    return this.view(rule, await this.lookup(m, [rule]));
  }

  create(dto: CreateApprovalRuleDto) {
    return this.dataSource.transaction(async (m) => {
      const fields = await this.checked(m, dto);
      const rule = await m.save(
        m.create(ApprovalRule, {
          ...fields,
          code: await this.nextCode(m),
          priority: dto.priority ?? 0,
          is_active: dto.is_active ?? true,
        }),
      );
      await m.save(this.stepRows(m, rule.id, dto.steps));
      return this.findOne(rule.id, m);
    });
  }

  update(id: number, dto: UpdateApprovalRuleDto) {
    return this.dataSource.transaction(async (m) => {
      const rule = await m.findOne(ApprovalRule, { where: { id } });
      if (!rule) throw new NotFoundException(`Approval rule ${id} not found`);
      const merged = {
        name: dto.name ?? rule.name,
        document_type_id: dto.document_type_id === undefined ? rule.document_type_id : dto.document_type_id,
        org_unit_id: dto.org_unit_id === undefined ? rule.org_unit_id : dto.org_unit_id,
        amount_min: dto.amount_min === undefined ? (rule.amount_min == null ? null : Number(rule.amount_min)) : dto.amount_min,
        amount_max: dto.amount_max === undefined ? (rule.amount_max == null ? null : Number(rule.amount_max)) : dto.amount_max,
        currency: dto.currency === undefined ? rule.currency : dto.currency,
        doc_levels: dto.doc_levels === undefined ? rule.conditions?.doc_levels : dto.doc_levels,
        steps: dto.steps ?? [],
      };
      const fields = await this.checked(m, merged, !dto.steps);
      Object.assign(rule, fields);
      if (dto.priority !== undefined) rule.priority = dto.priority;
      if (dto.is_active !== undefined) rule.is_active = dto.is_active;
      await m.save(rule);
      if (dto.steps) {
        await m.delete(ApprovalRuleStep, { rule_id: id });
        await m.save(this.stepRows(m, id, dto.steps));
      }
      return this.findOne(id, m);
    });
  }

  /** Documents in flight keep the route they were given (approval_step is a copy), so a rule can always be deleted */
  async remove(id: number) {
    const m = this.dataSource.manager;
    const rule = await m.findOne(ApprovalRule, { where: { id } });
    if (!rule) throw new NotFoundException(`Approval rule ${id} not found`);
    await m.remove(rule);
    return { id };
  }

  // ---------------------------------------------------------------- default chain of a form

  /**
   * The default chain of a form (ສາຍອະນຸມັດເລີ່ມຕົ້ນ): the plain rule of the form, without amount, unit or level limits.
   * Prototype: choosing the form fills the approver list with it, and the creator can still change it.
   */
  private defaultRuleOf(m: EntityManager, typeId: number) {
    return m
      .createQueryBuilder(ApprovalRule, 'r')
      .leftJoinAndSelect('r.steps', 's')
      .where('r.document_type_id = :t AND r.org_unit_id IS NULL AND r.currency IS NULL AND r.conditions IS NULL', { t: typeId })
      .orderBy('r.id', 'ASC')
      .addOrderBy('s.step_order', 'ASC')
      .getOne();
  }

  /** Steps in order. A step is the head of the creator's unit (own_level) or one or more named seats (several = a group: any one may approve) */
  async chainOf(typeId: number, m: EntityManager = this.dataSource.manager): Promise<ChainStep[]> {
    const rule = await this.defaultRuleOf(m, typeId);
    const out: ChainStep[] = [];
    let group: number | null = null;
    for (const s of rule?.steps ?? []) {
      if (s.target_kind === TargetKind.UNIT_HEAD) {
        out.push({ own_level: s.level ?? 2 });
        group = null;
      } else if (s.target_position_id) {
        const joins = s.mode === StepMode.PARALLEL && s.parallel_group != null && s.parallel_group === group && out.length > 0;
        if (joins) out[out.length - 1].position_ids!.push(s.target_position_id);
        else out.push({ position_ids: [s.target_position_id] });
        group = s.mode === StepMode.PARALLEL ? s.parallel_group : null;
      }
    }
    return out;
  }

  /** Replaces the default chain of a form. An empty chain removes it (the creator picks everyone) */
  async setChain(m: EntityManager, type: DocumentType, chain: ChainStep[]) {
    const rule = await this.defaultRuleOf(m, type.id);
    if (!chain.length) {
      if (rule) await m.remove(rule);
      return;
    }
    const steps: RuleStepDto[] = [];
    chain.forEach((c, i) => {
      if (c.own_level != null) steps.push({ target_kind: TargetKind.UNIT_HEAD, level: c.own_level });
      else {
        const ids = [...new Set(c.position_ids ?? [])];
        for (const id of ids) {
          steps.push({ target_kind: TargetKind.POSITION, target_position_id: id, ...(ids.length > 1 ? { mode: StepMode.PARALLEL, parallel_group: i + 1 } : {}) });
        }
      }
    });
    await this.checkSteps(m, steps);
    const target =
      rule ??
      (await m.save(
        m.create(ApprovalRule, {
          code: await this.nextCode(m),
          name: `ສາຍເລີ່ມຕົ້ນ · ${type.name_lo}`.slice(0, 150),
          document_type_id: type.id,
          priority: 0,
          is_active: true,
        }),
      ));
    await m.delete(ApprovalRuleStep, { rule_id: target.id });
    await m.save(this.stepRows(m, target.id, steps));
  }

  // ---------------------------------------------------------------- checks and views

  /** Validates a rule's fields and returns the columns to store */
  private async checked(
    m: EntityManager,
    d: {
      name: string;
      document_type_id?: number | null;
      org_unit_id?: number | null;
      amount_min?: number | null;
      amount_max?: number | null;
      currency?: string | null;
      doc_levels?: number[];
      steps: RuleStepDto[];
    },
    keepSteps = false,
  ) {
    const min = d.amount_min ?? null;
    const max = d.amount_max ?? null;
    const hasAmount = min != null || max != null;
    if (hasAmount && !d.currency) throw new BadRequestException('ໃສ່ສະກຸນເງິນ · a currency is needed when an amount limit is set');
    if (!hasAmount && d.currency) throw new BadRequestException('ສະກຸນເງິນໃຊ້ໄດ້ເມື່ອມີຂອບເຂດຈຳນວນເງິນ · set an amount limit or leave the currency empty');
    if (min != null && max != null && max < min) throw new BadRequestException('ຈຳນວນສູງສຸດຕ້ອງບໍ່ນ້ອຍກວ່າຕ່ຳສຸດ · amount_max must be at least amount_min');

    if (d.document_type_id != null && !(await m.existsBy(DocumentType, { id: d.document_type_id }))) {
      throw new NotFoundException(`Form ${d.document_type_id} not found`);
    }
    if (d.org_unit_id != null && !(await m.existsBy(OrgUnit, { id: d.org_unit_id }))) throw new NotFoundException(`Org unit ${d.org_unit_id} not found`);
    if (!keepSteps) await this.checkSteps(m, d.steps);

    const levels = [...new Set(d.doc_levels ?? [])].sort();
    return {
      name: d.name.trim(),
      document_type_id: d.document_type_id ?? null,
      org_unit_id: d.org_unit_id ?? null,
      amount_min: min == null ? null : min.toFixed(2),
      amount_max: max == null ? null : max.toFixed(2),
      currency: hasAmount ? d.currency! : null,
      conditions: levels.length ? { doc_levels: levels } : null,
    };
  }

  private async checkSteps(m: EntityManager, steps: RuleStepDto[]) {
    for (const [i, s] of steps.entries()) {
      const at = `ຂັ້ນທີ ${i + 1}`;
      if (s.target_kind === TargetKind.POSITION) {
        const p = s.target_position_id ? await m.findOne(Position, { where: { id: s.target_position_id } }) : null;
        if (!p) throw new BadRequestException(`${at}: ເລືອກຕຳແໜ່ງ · choose a seat`);
        if (!p.is_active) throw new BadRequestException(`${at}: ຕຳແໜ່ງ ${p.code} ປິດໃຊ້ງານແລ້ວ · the seat is inactive`);
      }
      if (s.target_kind === TargetKind.COMMITTEE && !s.target_org_unit_id) throw new BadRequestException(`${at}: ເລືອກຄະນະ · choose the committee`);
      if (s.target_org_unit_id && !(await m.existsBy(OrgUnit, { id: s.target_org_unit_id }))) {
        throw new NotFoundException(`${at}: org unit ${s.target_org_unit_id} not found`);
      }
      if (s.mode === StepMode.PARALLEL && s.parallel_group == null) throw new BadRequestException(`${at}: ຂັ້ນຂະໜານຕ້ອງມີກຸ່ມ · a parallel step needs a parallel_group`);
    }
  }

  private stepRows(m: EntityManager, ruleId: number, steps: RuleStepDto[]) {
    return steps.map((s, i) => {
      const parallel = s.mode === StepMode.PARALLEL;
      return m.create(ApprovalRuleStep, {
        rule_id: ruleId,
        step_order: i + 1,
        level: s.level ?? null,
        target_kind: s.target_kind,
        target_position_id: s.target_kind === TargetKind.POSITION ? (s.target_position_id ?? null) : null,
        target_org_unit_id: s.target_kind === TargetKind.COMMITTEE || s.target_org_unit_id ? (s.target_org_unit_id ?? null) : null,
        mode: parallel ? StepMode.PARALLEL : StepMode.SEQUENTIAL,
        parallel_group: parallel ? (s.parallel_group ?? null) : null,
        is_co_signer: s.is_co_signer ?? false,
        due_days: s.due_days ?? null,
      });
    });
  }

  private async nextCode(m: EntityManager) {
    const rows: { code: string }[] = await m.query(`SELECT code FROM approval_rule WHERE code ~ '^AR-[0-9]+$'`);
    const top = rows.reduce((n, r) => Math.max(n, Number(r.code.slice(3))), 0);
    const code = `AR-${String(top + 1).padStart(2, '0')}`;
    if (await m.existsBy(ApprovalRule, { code })) throw new ConflictException('Try again');
    return code;
  }

  /** Seats and units named by the rules' steps, for labels */
  private async lookup(m: EntityManager, rules: ApprovalRule[]) {
    const steps = rules.flatMap((r) => r.steps ?? []);
    const posIds = [...new Set(steps.map((s) => s.target_position_id).filter((x): x is number => !!x))];
    const unitIds = [...new Set(steps.map((s) => s.target_org_unit_id).filter((x): x is number => !!x))];
    const [positions, units] = await Promise.all([
      posIds.length ? m.createQueryBuilder(Position, 'p').innerJoinAndSelect('p.org_unit', 'ou').where('p.id IN (:...ids)', { ids: posIds }).getMany() : [],
      unitIds.length ? m.createQueryBuilder(OrgUnit, 'ou').where('ou.id IN (:...ids)', { ids: unitIds }).getMany() : [],
    ]);
    const unitRef = (u: OrgUnit): UnitRef => ({ id: u.id, code: u.code, name_lo: u.name_lo });
    return {
      seats: new Map<number, SeatRef>(
        positions.map((p) => [p.id, { id: p.id, code: p.code, title: p.title, level: p.level, org_unit: p.org_unit ? unitRef(p.org_unit) : null }]),
      ),
      units: new Map(units.map((u) => [u.id, unitRef(u)])),
    };
  }

  private view(r: ApprovalRule, lk: { seats: Map<number, SeatRef>; units: Map<number, UnitRef> }) {
    const steps = [...(r.steps ?? [])]
      .sort((a, b) => a.step_order - b.step_order)
      .map((s) => {
        const seat = s.target_position_id ? (lk.seats.get(s.target_position_id) ?? null) : null;
        const unit = s.target_org_unit_id ? (lk.units.get(s.target_org_unit_id) ?? null) : null;
        const label =
          s.target_kind === TargetKind.POSITION
            ? seat
              ? `${seat.title}${seat.org_unit ? ` · ${seat.org_unit.name_lo}` : ''}`
              : '—'
            : s.target_kind === TargetKind.COMMITTEE
              ? `${TARGET_KIND_LABELS[s.target_kind]}${unit ? ` · ${unit.name_lo}` : ''}`
              : s.target_kind === TargetKind.LEVEL_UP && s.level != null
                ? `${TARGET_KIND_LABELS[s.target_kind]} (ຮອດລະດັບ ${s.level})`
                : TARGET_KIND_LABELS[s.target_kind];
        return {
          id: s.id,
          step_order: s.step_order,
          target_kind: s.target_kind,
          target_kind_label: TARGET_KIND_LABELS[s.target_kind],
          target_position_id: s.target_position_id,
          target_org_unit_id: s.target_org_unit_id,
          level: s.level,
          mode: s.mode,
          parallel_group: s.parallel_group,
          is_co_signer: s.is_co_signer,
          due_days: s.due_days,
          position: seat,
          org_unit: unit,
          label,
        };
      });
    return {
      id: r.id,
      code: r.code,
      name: r.name,
      document_type_id: r.document_type_id,
      document_type: r.document_type ? { id: r.document_type.id, code: r.document_type.code, name_lo: r.document_type.name_lo } : null,
      org_unit_id: r.org_unit_id,
      org_unit: r.org_unit ? { id: r.org_unit.id, code: r.org_unit.code, name_lo: r.org_unit.name_lo } : null,
      amount_min: r.amount_min == null ? null : Number(r.amount_min),
      amount_max: r.amount_max == null ? null : Number(r.amount_max),
      currency: r.currency,
      doc_levels: r.conditions?.doc_levels ?? [],
      priority: r.priority,
      is_active: r.is_active,
      steps,
      created_at: r.created_at,
      updated_at: r.updated_at,
    };
  }
}
