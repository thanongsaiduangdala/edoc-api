import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';
import { SECRECY_LABELS } from '../../common/enums/secrecy.enum';
import { DEFAULT_NUMBER_FORMAT, DocumentType } from '../../models/document-type.entity';
import { Template } from '../../models/template.entity';

export type FormAccess = {
  mode?: 'all' | 'dept' | 'self';
  org_unit_ids?: number[];
  user_ids?: number[];
};

/** Who may use a form when creating a document (document_type.submitter_rule). Missing rule: everyone */
export function canUseForm(rule: Record<string, unknown> | null, userId: number, unitIds: number[]) {
  const a = (rule ?? {}) as FormAccess;
  if (!a.mode || a.mode === 'all') return true;
  if (a.mode === 'dept') return unitIds.some((u) => a.org_unit_ids?.includes(u));
  return !!a.user_ids?.includes(userId);
}

@Injectable()
export class DocumentTypeService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** Active types with their active template (ແບບຟອມ in the create page) */
  async findActive(who?: { userId: number; unitIds: number[] }) {
    const all = await this.dataSource.manager.find(DocumentType, { where: { is_active: true }, order: { id: 'ASC' } });
    const types = who ? all.filter((t) => canUseForm(t.submitter_rule, who.userId, who.unitIds)) : all;
    return this.views(types);
  }

  async findOne(id: number) {
    const row = await this.dataSource.manager.findOne(DocumentType, { where: { id } });
    if (!row) throw new NotFoundException(`Document type ${id} not found`);
    return (await this.views([row]))[0];
  }

  async views(types: DocumentType[]) {
    const tpls = types.length
      ? await this.dataSource.manager.find(Template, { where: { document_type_id: In(types.map((t) => t.id)), is_active: true } })
      : [];
    const byType = new Map(tpls.map((t) => [t.document_type_id, t]));
    return types.map((t) => {
      const tpl = byType.get(t.id);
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
        number_format: t.number_format ?? DEFAULT_NUMBER_FORMAT,
        required_attachments: t.required_attachments ?? [],
        template: tpl ? { id: tpl.id, version: tpl.version, body: tpl.body, fields: tpl.fields ?? [] } : null,
      };
    });
  }
}
