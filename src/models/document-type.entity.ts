import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { AmountMode, SignatureMethod } from '../common/enums/document-status.enum';
import { Secrecy } from '../common/enums/secrecy.enum';
import type { OrgUnit } from './org-unit.entity';
import type { Template } from './template.entity';

export const DEFAULT_NUMBER_FORMAT = 'APB/{unit}/{year}/{seq}';

@Entity('document_type')
// sync compares checks by name only: rename one when its rule changes
@Check('ck_document_type_secrecy_v2', `"secrecy" IN ('public','internal','confidential','strictly_secret')`)
@Check('ck_document_type_signature', `"signature_method" IN ('pin_otp','pki','none')`)
@Check('ck_document_type_amount_mode', `"amount_mode" IN ('yes','no','sometimes')`)
@Index('uq_document_type_catalog_code', ['catalog_code'], { unique: true, where: '"catalog_code" IS NOT NULL' })
export class DocumentType {
  @PrimaryGeneratedColumn()
  id: number;

  @Index('uq_document_type_code', { unique: true })
  @Column({ type: 'varchar', length: 10 })
  code: string;

  @Column({ type: 'varchar', length: 10, nullable: true })
  catalog_code: string | null;

  /** e.g. APB/{unit}/{type}/{year}/{seq}. Null uses DEFAULT_NUMBER_FORMAT */
  @Column({ type: 'varchar', length: 100, nullable: true })
  number_format: string | null;

  @Column({ type: 'varchar', length: 150 })
  name_lo: string;

  @Column({ type: 'varchar', length: 150, nullable: true })
  name_en: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  category: string | null;

  @Column({ type: 'int', nullable: true })
  owner_org_unit_id: number | null;

  @ManyToOne('OrgUnit', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'owner_org_unit_id' })
  owner_org_unit?: OrgUnit | null;

  @Column({ type: 'varchar', length: 30, default: Secrecy.INTERNAL })
  secrecy: Secrecy;

  @Column({ type: 'varchar', length: 20, default: SignatureMethod.PIN_OTP })
  signature_method: SignatureMethod;

  @Column({ type: 'boolean', default: false })
  require_mfa: boolean;

  @Column({ type: 'boolean', default: true })
  requires_approval: boolean;

  @Column({ type: 'int', default: 7 })
  sla_days: number;

  @Column({ type: 'int', nullable: true })
  retention_years: number | null;

  @Column({ type: 'boolean', default: false })
  is_permanent: boolean;

  @Column({ type: 'varchar', length: 10, default: AmountMode.NO })
  amount_mode: AmountMode;

  @Column({ type: 'jsonb', nullable: true })
  submitter_rule: Record<string, unknown> | null;

  @Column({ type: 'jsonb', nullable: true })
  required_attachments: string[] | null;

  @Column({ type: 'int', nullable: true })
  max_file_mb: number | null;

  @Column({ type: 'jsonb', nullable: true })
  allowed_file_types: string[] | null;

  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @OneToMany('Template', (t: Template) => t.document_type)
  templates?: Template[];

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
