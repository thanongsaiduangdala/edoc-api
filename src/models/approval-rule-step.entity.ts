import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { StepMode } from '../common/enums/document-status.enum';
import type { ApprovalRule } from './approval-rule.entity';
import type { OrgUnit } from './org-unit.entity';
import type { Position } from './position.entity';

/** Who signs a rule step */
export enum TargetKind {
  /** A named seat */
  POSITION = 'position',
  /** Head of the submitting unit */
  UNIT_HEAD = 'unit_head',
  /** The seat at the next level above the author */
  LEVEL_UP = 'level_up',
  /** The head seat of a committee (an org unit) */
  COMMITTEE = 'committee',
}

@Entity('approval_rule_step')
@Check('ck_approval_rule_step_mode', `"mode" IN ('sequential','parallel')`)
@Check('ck_approval_rule_step_target_kind', `"target_kind" IN ('position','unit_head','level_up','committee')`)
@Check('ck_approval_rule_step_position', `"target_kind" <> 'position' OR "target_position_id" IS NOT NULL`)
@Check('ck_approval_rule_step_due', `"due_days" IS NULL OR "due_days" > 0`)
@Index('ix_approval_rule_step_rule_order', ['rule_id', 'step_order'])
export class ApprovalRuleStep {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  rule_id: number;

  @ManyToOne('ApprovalRule', (r: ApprovalRule) => r.steps, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'rule_id' })
  rule?: ApprovalRule;

  @Column({ type: 'int' })
  step_order: number;

  /** For level_up: the highest level number (closest to the board) the step may climb to */
  @Column({ type: 'smallint', nullable: true })
  level: number | null;

  @Column({ type: 'varchar', length: 15, default: TargetKind.POSITION })
  target_kind: TargetKind;

  @Column({ type: 'int', nullable: true })
  target_position_id: number | null;

  @ManyToOne('Position', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'target_position_id' })
  target_position?: Position | null;

  /** The department or committee that reviews */
  @Column({ type: 'int', nullable: true })
  target_org_unit_id: number | null;

  @ManyToOne('OrgUnit', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'target_org_unit_id' })
  target_org_unit?: OrgUnit | null;

  @Column({ type: 'varchar', length: 15, default: StepMode.SEQUENTIAL })
  mode: StepMode;

  @Column({ type: 'int', nullable: true })
  parallel_group: number | null;

  @Column({ type: 'boolean', default: false })
  is_co_signer: boolean;

  /** Overrides document_type.sla_days for this step */
  @Column({ type: 'int', nullable: true })
  due_days: number | null;
}
