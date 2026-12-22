import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  SelectQueryBuilder,
  UpdateDateColumn,
} from 'typeorm';
import { StepMode, StepStatus } from '../common/enums/document-status.enum';
import type { Document } from './document.entity';
import type { Position } from './position.entity';
import { HELD_TODAY_SQL } from './user-position.entity';

/** Latest round of step s */
export const LATEST_ROUND_SQL = '(SELECT MAX(x.round) FROM approval_step x WHERE x.document_id = s.document_id)';

/** Step s belongs to a seat that user :uid holds today */
export const MY_SEAT_SQL = `s.position_id IN (SELECT up.position_id FROM user_position up WHERE up.user_id = :uid AND ${HELD_TODAY_SQL})`;

/**
 * The route of a document. In the prototype the creator picks the approvers in step 1
 * ("ຜູ້ອະນຸມັດ / ຜູ້ເຊັນ ຕາມລຳດັບ"), so a draft already has its planned steps (status waiting).
 * Submit turns the first step_order into current.
 */
@Entity('approval_step')
@Check('ck_approval_step_status', `"status" IN ('waiting','current','approved','rejected','returned','skipped')`)
@Check('ck_approval_step_mode', `"mode" IN ('sequential','parallel')`)
@Index('ix_approval_step_document_round', ['document_id', 'round', 'step_order'])
@Index('ix_approval_step_position_status', ['position_id', 'status'])
export class ApprovalStep {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  document_id: number;

  @ManyToOne('Document', (d: Document) => d.steps, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'document_id' })
  document?: Document;

  /** Null for steps chosen by hand, as in the prototype */
  @Column({ type: 'int', nullable: true })
  rule_step_id: number | null;

  @Column({ type: 'smallint', default: 1 })
  round: number;

  @Column({ type: 'int' })
  step_order: number;

  @Column({ type: 'varchar', length: 15, default: StepMode.SEQUENTIAL })
  mode: StepMode;

  @Column({ type: 'int', nullable: true })
  parallel_group: number | null;

  @Column({ type: 'int', nullable: true })
  parent_step_id: number | null;

  @Column({ type: 'int' })
  position_id: number;

  @ManyToOne('Position', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'position_id' })
  position?: Position;

  @Column({ type: 'boolean', default: false })
  is_co_signer: boolean;

  @Column({ type: 'varchar', length: 15, default: StepStatus.WAITING })
  status: StepStatus;

  @Column({ type: 'varchar', length: 15, nullable: true })
  action: string | null;

  @Column({ type: 'int', nullable: true })
  acted_by: number | null;

  @Column({ type: 'int', nullable: true })
  delegation_id: number | null;

  @Column({ type: 'text', nullable: true })
  comment: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  due_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  acted_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  escalated_at: Date | null;

  @Column({ type: 'int', nullable: true })
  escalated_to_position_id: number | null;

  @Column({ type: 'smallint', default: 0 })
  reminder_count: number;

  @Column({ type: 'timestamptz', nullable: true })
  last_reminded_at: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;

  // ---------- Links (joins). Expect approval_step to be aliased as "s". ----------

  /** approval_step → position (as "p") */
  static withPosition(qb: SelectQueryBuilder<ApprovalStep>) {
    return qb.innerJoinAndSelect('s.position', 'p');
  }

  /** approval_step → position (as "p") → org_unit (as "ou") */
  static withPositionAndOrgUnit(qb: SelectQueryBuilder<ApprovalStep>) {
    return qb.innerJoinAndSelect('s.position', 'p').innerJoinAndSelect('p.org_unit', 'ou');
  }

  /** Only the latest round of each document */
  static whereLatestRound(qb: SelectQueryBuilder<ApprovalStep>) {
    return qb.andWhere(`s.round = ${LATEST_ROUND_SQL}`);
  }

  /** Only steps sitting on a seat that user `userId` holds today */
  static whereMySeat(qb: SelectQueryBuilder<ApprovalStep>, userId: number) {
    return qb.andWhere(MY_SEAT_SQL, { uid: userId });
  }
}
