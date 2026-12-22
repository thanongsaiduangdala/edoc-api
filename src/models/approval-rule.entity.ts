import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type { ApprovalRuleStep } from './approval-rule-step.entity';
import type { DocumentType } from './document-type.entity';
import type { OrgUnit } from './org-unit.entity';

/** What else a rule can match on besides type, unit and amount */
export interface RuleConditions {
  /** Document levels (0 top secret … 4 general) this rule applies to. Empty or missing: any level */
  doc_levels?: number[];
}

/**
 * Approval matrix (ສາຍອະນຸມັດ): the route a document takes, chosen by type, unit, amount and level.
 * The matching rule with the highest priority wins; its steps become the suggested route.
 */
@Entity('approval_rule')
@Check(
  'ck_approval_rule_amount',
  `("amount_max" IS NULL OR "amount_min" IS NULL OR "amount_max" >= "amount_min") AND (("amount_min" IS NULL AND "amount_max" IS NULL) = ("currency" IS NULL))`,
)
@Index('ix_approval_rule_type_active', ['document_type_id', 'is_active'])
export class ApprovalRule {
  @PrimaryGeneratedColumn()
  id: number;

  /** Null applies to any type */
  @Column({ type: 'int', nullable: true })
  document_type_id: number | null;

  @ManyToOne('DocumentType', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'document_type_id' })
  document_type?: DocumentType | null;

  @Index('uq_approval_rule_code', { unique: true })
  @Column({ type: 'varchar', length: 10 })
  code: string;

  /** Limits the rule to one unit and the units below it. Null applies everywhere */
  @Column({ type: 'int', nullable: true })
  org_unit_id: number | null;

  @ManyToOne('OrgUnit', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'org_unit_id' })
  org_unit?: OrgUnit | null;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'numeric', precision: 18, scale: 2, nullable: true })
  amount_min: string | null;

  @Column({ type: 'numeric', precision: 18, scale: 2, nullable: true })
  amount_max: string | null;

  @Column({ type: 'char', length: 3, nullable: true })
  currency: string | null;

  @Column({ type: 'jsonb', nullable: true })
  conditions: RuleConditions | null;

  @Column({ type: 'int', default: 0 })
  priority: number;

  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @OneToMany('ApprovalRuleStep', (s: ApprovalRuleStep) => s.rule, { cascade: ['insert'] })
  steps?: ApprovalRuleStep[];

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
