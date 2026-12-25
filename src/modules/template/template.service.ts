import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { SECRECY_LABELS } from '../../common/enums/secrecy.enum';
import type { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { CreateFormDto } from '../../dto/create-template.dto';
import { UpdateFormDto } from '../../dto/update-template.dto';
import { ApprovalRule } from '../../models/approval-rule.entity';
import { DEFAULT_NUMBER_FORMAT, DocumentType } from '../../models/document-type.entity';
import { Document } from '../../models/document.entity';
import { Template, type TemplateField } from '../../models/template.entity';
import { Position } from '../../models/position.entity';
import { ApprovalRuleService, type ChainStep } from '../approval-rule/approval-rule.service';
import type { FormAccess } from '../document-type/document-type.service';
import { sanitizeHtml } from '../document/document.service';

/** Names the system fills in by itself (see DocumentService.mergeValues) */
const SYSTEM_FIELDS = new Set(['User_Name', 'Position', 'Department', 'Current_Date', 'Doc_No', 'Title', 'Doc_Type']);

/** Forms (ແບບຟອມ): document types with their versioned templates */
@Injectable()
export class TemplateService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly rules: ApprovalRuleService,
  ) {}

  async findAll(search?: string) {
    const m = this.dataSource.manager;
    const types = await m.find(DocumentType, { order: { id: 'ASC' } });
    const views = await this.views(m, types);
    const words = (search ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    return views.filter((v) => {
      if (!words.length) return true;
      const text = [v.code, v.name_lo, v.name_en, v.category].join(' ').toLowerCase();
      return words.every((w) => text.includes(w));
    });
  }

  async findOne(id: number, m: EntityManager = this.dataSource.manager) {
    const type = await m.findOne(DocumentType, { where: { id } });
    if (!type) throw new NotFoundException(`Form ${id} not found`);
    return (await this.views(m, [type]))[0];
  }

  /** Every saved version of the template, newest first */
  async versions(id: number) {
    const m = this.dataSource.manager;
    await this.findOne(id, m);
    const rows = await m.find(Template, { where: { document_type_id: id }, order: { version: 'DESC' } });
    return rows.map((t) => ({
      id: t.id,
      version: t.version,
      is_active: t.is_active,
      body: t.body,
      fields: t.fields ?? [],
      created_by: t.created_by,
      created_at: t.created_at,
    }));
  }

  create(dto: CreateFormDto, actor: AuthUser) {
    return this.dataSource.transaction(async (m) => {
      if (dto.code && (await m.existsBy(DocumentType, { code: dto.code }))) throw new ConflictException(`ລະຫັດ ${dto.code} ມີແລ້ວ · code already used`);
      const { body, fields, chain, access, ...type } = dto;
      const code = dto.code || (await this.nextCode(m));
      const saved = await m.save(
        m.create(DocumentType, {
          ...type,
          code,
          name_en: type.name_en || null,
          category: type.category || null,
          number_format: type.number_format || null,
          submitter_rule: this.accessRule(access, actor),
        }),
      );
      await this.saveTemplate(m, saved.id, 1, body ?? '', fields, actor);
      if (chain?.length) await this.rules.setChain(m, saved, chain);
      return this.findOne(saved.id, m);
    });
  }

  /** A free code for a form made without one: F001, F002... */
  private async nextCode(m: EntityManager) {
    let n = (await m.count(DocumentType)) + 1;
    const code = () => `F${String(n).padStart(3, '0')}`;
    while (await m.existsBy(DocumentType, { code: code() })) n++;
    return code();
  }

  update(id: number, dto: UpdateFormDto, actor: AuthUser) {
    return this.dataSource.transaction(async (m) => {
      const type = await m.findOne(DocumentType, { where: { id } });
      if (!type) throw new NotFoundException(`Form ${id} not found`);
      const { body, fields, chain, access, ...rest } = dto;
      if (access) type.submitter_rule = this.accessRule(access, actor);
      Object.assign(type, {
        ...rest,
        ...('name_en' in rest ? { name_en: rest.name_en || null } : {}),
        ...('category' in rest ? { category: rest.category || null } : {}),
        ...('number_format' in rest ? { number_format: rest.number_format || null } : {}),
      });
      await m.save(type);
      if (chain) await this.rules.setChain(m, type, chain);

      if (body !== undefined || fields !== undefined) {
        const active = await m.findOne(Template, { where: { document_type_id: id, is_active: true } });
        const nextBody = body === undefined ? (active?.body ?? '') : sanitizeHtml(body);
        const same =
          active && active.body === nextBody && (fields === undefined || JSON.stringify(active.fields ?? []) === JSON.stringify(fields));
        if (!same) {
          const last = await m.createQueryBuilder(Template, 't').select('MAX(t.version)', 'v').where('t.document_type_id = :id', { id }).getRawOne<{ v: number | null }>();
          await this.saveTemplate(m, id, Number(last?.v ?? 0) + 1, nextBody, fields ?? active?.fields ?? undefined, actor);
        }
      }
      return this.findOne(id, m);
    });
  }

  /** A form that was ever used stays (documents point to it): turn it off instead */
  async remove(id: number) {
    const m = this.dataSource.manager;
    const type = await m.findOne(DocumentType, { where: { id } });
    if (!type) throw new NotFoundException(`Form ${id} not found`);
    const [docs, rules] = await Promise.all([m.countBy(Document, { document_type_id: id }), m.countBy(ApprovalRule, { document_type_id: id })]);
    if (docs) throw new ConflictException(`ມີເອກະສານ ${docs} ສະບັບໃຊ້ແບບຟອມນີ້ · ປິດການໃຊ້ງານແທນການລຶບ (${docs} documents use this form: deactivate it instead)`);
    if (rules > ((await this.rules.chainOf(id)).length ? 1 : 0)) {
      throw new ConflictException(`ມີສາຍອະນຸມັດອື່ນອ້າງເຖິງແບບຟອມນີ້ · ລຶບ ຫຼື ປ່ຽນສາຍເຫຼົ່ານັ້ນກ່ອນ (other approval rules use this form)`);
    }
    await this.dataSource.transaction(async (t) => {
      await this.rules.setChain(t, type, []);
      await t.delete(Template, { document_type_id: id });
      await t.delete(DocumentType, { id });
    });
    return { id };
  }

  // ---------------------------------------------------------------- helpers

  private accessRule(access: { mode: 'all' | 'dept' | 'self'; org_unit_ids?: number[] } | undefined, actor: AuthUser): FormAccess | null {
    if (!access || access.mode === 'all') return null;
    if (access.mode === 'dept') return { mode: 'dept', org_unit_ids: [...new Set(access.org_unit_ids ?? [])] };
    return { mode: 'self', user_ids: [actor.id] };
  }

  /** The chain with seat names, for the editor */
  private async chainView(m: EntityManager, chain: ChainStep[]) {
    const ids = [...new Set(chain.flatMap((c) => c.position_ids ?? []))];
    const seats = ids.length ? await m.createQueryBuilder(Position, 'p').innerJoinAndSelect('p.org_unit', 'ou').where('p.id IN (:...ids)', { ids }).getMany() : [];
    const byId = new Map(seats.map((p) => [p.id, p]));
    return chain.map((c) => ({
      own_level: c.own_level ?? null,
      label: c.own_level != null ? (c.own_level === 3 ? 'ຫົວໜ້າໜ່ວຍ (ພະແນກຂອງຜູ້ສ້າງ)' : 'ຫົວໜ້າພະແນກ (ພະແນກຂອງຜູ້ສ້າງ)') : null,
      positions: (c.position_ids ?? []).map((id) => {
        const p = byId.get(id);
        return { id, code: p?.code ?? null, title: p?.title ?? null, level: p?.level ?? null, org_unit: p?.org_unit?.name_lo ?? null, org_unit_en: p?.org_unit?.name_en ?? null, is_active: p?.is_active ?? false };
      }),
    }));
  }

  /** Retires the active template and stores the next version as the active one */
  private async saveTemplate(m: EntityManager, typeId: number, version: number, body: string, fields: TemplateField[] | undefined, actor: AuthUser) {
    const clean = sanitizeHtml(body);
    await m.update(Template, { document_type_id: typeId, is_active: true }, { is_active: false });
    return m.save(
      m.create(Template, {
        document_type_id: typeId,
        version,
        body: clean,
        fields: fields?.length ? fields : this.fieldsIn(clean),
        is_active: true,
        created_by: actor.id,
      }),
    );
  }

  /** {Names} in a layout, as fields: the system ones are filled in, the rest are typed by the author */
  private fieldsIn(body: string): TemplateField[] {
    const keys = [...new Set([...body.matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g)].map((x) => x[1]))];
    return keys.map((key) => ({ key, label: key.replaceAll('_', ' '), kind: SYSTEM_FIELDS.has(key) ? ('merge' as const) : ('input' as const) }));
  }

  private async views(m: EntityManager, types: DocumentType[]) {
    if (!types.length) return [];
    const ids = types.map((t) => t.id);
    const [tpls, versions, docs, rules] = await Promise.all([
      m.createQueryBuilder(Template, 't').where('t.document_type_id IN (:...ids) AND t.is_active = true', { ids }).getMany(),
      m
        .createQueryBuilder(Template, 't')
        .select('t.document_type_id', 'id')
        .addSelect('COUNT(*)::int', 'n')
        .where('t.document_type_id IN (:...ids)', { ids })
        .groupBy('t.document_type_id')
        .getRawMany<{ id: number; n: number }>(),
      m
        .createQueryBuilder(Document, 'd')
        .select('d.document_type_id', 'id')
        .addSelect('COUNT(*)::int', 'n')
        .where('d.document_type_id IN (:...ids)', { ids })
        .groupBy('d.document_type_id')
        .getRawMany<{ id: number; n: number }>(),
      m
        .createQueryBuilder(ApprovalRule, 'r')
        .select('r.document_type_id', 'id')
        .addSelect('COUNT(*)::int', 'n')
        .where('r.document_type_id IN (:...ids)', { ids })
        .groupBy('r.document_type_id')
        .getRawMany<{ id: number; n: number }>(),
    ]);
    const tpl = new Map(tpls.map((t) => [t.document_type_id, t]));
    const count = (rows: { id: number; n: number }[]) => new Map(rows.map((r) => [Number(r.id), Number(r.n)]));
    const vc = count(versions);
    const dc = count(docs);
    const rc = count(rules);
    const chains = new Map<number, Awaited<ReturnType<TemplateService['chainView']>>>();
    for (const t of types) chains.set(t.id, await this.chainView(m, await this.rules.chainOf(t.id, m)));
    return types.map((t) => {
      const a = tpl.get(t.id);
      return {
        id: t.id,
        code: t.code,
        catalog_code: t.catalog_code,
        name_lo: t.name_lo,
        name_en: t.name_en,
        category: t.category,
        secrecy: t.secrecy,
        secrecy_label: SECRECY_LABELS[t.secrecy],
        signature_method: t.signature_method,
        require_mfa: t.require_mfa,
        requires_approval: t.requires_approval,
        sla_days: t.sla_days,
        retention_years: t.retention_years,
        is_permanent: t.is_permanent,
        amount_mode: t.amount_mode,
        number_format: t.number_format,
        number_format_effective: t.number_format ?? DEFAULT_NUMBER_FORMAT,
        required_attachments: t.required_attachments ?? [],
        is_active: t.is_active,
        access: { mode: 'all', org_unit_ids: [], user_ids: [], ...(t.submitter_rule ?? {}) } as FormAccess,
        chain: chains.get(t.id) ?? [],
        template: a ? { id: a.id, version: a.version, body: a.body, fields: a.fields ?? [], updated_at: a.created_at } : null,
        version_count: vc.get(t.id) ?? 0,
        document_count: dc.get(t.id) ?? 0,
        rule_count: rc.get(t.id) ?? 0,
        created_at: t.created_at,
        updated_at: t.updated_at,
      };
    });
  }
}
