import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  ObjectLiteral,
  SelectQueryBuilder,
  UpdateDateColumn,
} from 'typeorm';
import { DocumentDirection, DocumentStatus } from '../common/enums/document-status.enum';
import { Secrecy } from '../common/enums/secrecy.enum';
import { LATEST_ROUND_SQL, MY_SEAT_SQL, type ApprovalStep } from './approval-step.entity';
import type { DocumentType } from './document-type.entity';
import type { DocumentVersion } from './document-version.entity';
import type { Folder } from './folder.entity';
import type { OrgUnit } from './org-unit.entity';
import type { Position } from './position.entity';
import type { Template } from './template.entity';
import { HELD_TODAY_SQL } from './user-position.entity';
import type { UserRef } from './user-ref.entity';

/** User :uid is part of document d: its author, in its route (once submitted), acted on it, or was asked for an opinion */
export const INVOLVED_SQL = `(d.created_by = :uid
  OR (d.status NOT IN ('draft','cancelled') AND (
    EXISTS (SELECT 1 FROM approval_step s WHERE s.document_id = d.id AND s.acted_by = :uid)
    OR EXISTS (SELECT 1 FROM document_event ev WHERE ev.document_id = d.id AND ev.user_id = :uid AND ev.kind IN ('approve','step_back'))
    OR EXISTS (SELECT 1 FROM document_opinion o WHERE o.document_id = d.id AND o.user_id = :uid)
    OR EXISTS (SELECT 1 FROM approval_step s JOIN user_position up ON up.position_id = s.position_id
               WHERE s.document_id = d.id AND s.round = ${LATEST_ROUND_SQL} AND up.user_id = :uid AND ${HELD_TODAY_SQL}))))`;

/** The creator shared document d with user :uid, drafts included */
export const SHARED_SQL = `(d.status <> 'cancelled' AND EXISTS (SELECT 1 FROM document_access da WHERE da.document_id = d.id AND da.user_id = :uid))`;

/**
 * User :uid may open document d. Prototype v126: once sent, Public and Internal are open to everyone;
 * Confidential and Restricted only to the people involved and those the creator shared it with.
 */
export const VISIBLE_SQL = `(${INVOLVED_SQL} OR ${SHARED_SQL}
  OR (d.secrecy IN ('public','internal') AND d.status NOT IN ('draft','cancelled')))`;

/** Never hard-deleted: cancelling sets status = cancelled */
@Entity('document')
@Check(
  'ck_document_status',
  `"status" IN ('draft','registered','intake_rejected','in_approval','returned','rejected','approved','replied','archived','cancelled')`,
)
@Check('ck_document_direction', `"direction" IN ('internal','inbound','outbound')`)
// sync compares checks by name only: rename one when its rule changes
@Check('ck_document_secrecy_v2', `"secrecy" IN ('public','internal','confidential','strictly_secret')`)
@Check('ck_document_level', `"doc_level" BETWEEN 0 AND 4`)
@Check('ck_document_currency', `("amount" IS NULL AND "currency" IS NULL) OR ("amount" IS NOT NULL AND "currency" IS NOT NULL)`)
@Index('uq_document_doc_number', ['doc_number'], { unique: true, where: '"doc_number" IS NOT NULL' })
@Index('uq_document_verification_code', ['verification_code'], { unique: true, where: '"verification_code" IS NOT NULL' })
@Index('ix_document_created_by_status', ['created_by', 'status'])
export class Document {
  @PrimaryGeneratedColumn()
  id: number;

  /** e.g. APB/IT/2026/0894. Null until a number is issued at submit */
  @Column({ type: 'varchar', length: 50, nullable: true })
  doc_number: string | null;

  @Index('ix_document_type_id')
  @Column({ type: 'int' })
  document_type_id: number;

  @ManyToOne('DocumentType', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'document_type_id' })
  document_type?: DocumentType;

  @Index('ix_document_org_unit_id')
  @Column({ type: 'int' })
  org_unit_id: number;

  @ManyToOne('OrgUnit', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'org_unit_id' })
  org_unit?: OrgUnit;

  @Index('ix_document_folder_id')
  @Column({ type: 'int', nullable: true })
  folder_id: number | null;

  @ManyToOne('Folder', { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'folder_id' })
  folder?: Folder | null;

  @Column({ type: 'int' })
  created_by: number;

  @ManyToOne('UserRef', { createForeignKeyConstraints: false })
  @JoinColumn({ name: 'created_by' })
  creator?: UserRef;

  /** The seat the author held when creating. Routing starts here */
  @Column({ type: 'int', nullable: true })
  created_position_id: number | null;

  @ManyToOne('Position', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_position_id' })
  created_position?: Position | null;

  @Column({ type: 'int', nullable: true })
  coordinator_user_id: number | null;

  @Column({ type: 'int', nullable: true })
  template_id: number | null;

  @ManyToOne('Template', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'template_id' })
  template?: Template | null;

  @Column({ type: 'varchar', length: 10, default: DocumentDirection.INTERNAL })
  direction: DocumentDirection;

  @Column({ type: 'int', nullable: true })
  external_party_id: number | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  external_ref_no: string | null;

  @Column({ type: 'date', nullable: true })
  received_date: string | null;

  @Column({ type: 'varchar', length: 255 })
  title: string;

  @Column({ type: 'varchar', length: 20, default: DocumentStatus.DRAFT })
  status: DocumentStatus;

  @Column({ type: 'varchar', length: 30 })
  secrecy: Secrecy;

  /** Prototype: "ລະຫັດເປີດເອກະສານ" for ລັບສຸດຍອດ papers. scrypt hash, never returned */
  @Column({ type: 'varchar', length: 300, nullable: true, select: false })
  access_code_hash: string | null;

  @Column({ type: 'smallint', default: 4 })
  doc_level: number;

  @Column({ type: 'boolean', default: false })
  is_urgent: boolean;

  @Column({ type: 'numeric', precision: 18, scale: 2, nullable: true })
  amount: string | null;

  @Column({ type: 'char', length: 3, nullable: true })
  currency: string | null;

  @Column({ type: 'jsonb', nullable: true })
  form_data: Record<string, unknown> | null;

  @Column({ type: 'int', nullable: true })
  current_version_id: number | null;

  @ManyToOne('DocumentVersion', { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'current_version_id' })
  current_version?: DocumentVersion | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  verification_code: string | null;

  @Column({ type: 'date', nullable: true })
  retention_until: string | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  intake_result: string | null;

  @Column({ type: 'int', nullable: true })
  intake_by: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  intake_at: Date | null;

  @Column({ type: 'text', nullable: true })
  intake_note: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  submitted_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  approved_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  archived_at: Date | null;

  @OneToMany('DocumentVersion', (v: DocumentVersion) => v.document)
  versions?: DocumentVersion[];

  @OneToMany('ApprovalStep', (s: ApprovalStep) => s.document)
  steps?: ApprovalStep[];

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;

  /** Expects document aliased as "d" */
  static withDetails(qb: SelectQueryBuilder<Document>) {
    return qb
      .innerJoinAndSelect('d.document_type', 'dt')
      .innerJoinAndSelect('d.org_unit', 'ou')
      .leftJoinAndSelect('d.created_position', 'cp')
      .leftJoinAndSelect('d.folder', 'f')
      .leftJoinAndSelect('d.current_version', 'cv')
      .leftJoin('d.creator', 'u')
      .addSelect(['u.id', 'u.full_name', 'u.display_name', 'u.email'])
      .withDeleted();
  }

  /** Lighter joins for list tables: type and unit names, and the author's name. Expects document aliased as "d" */
  static withListSummary(qb: SelectQueryBuilder<Document>) {
    return qb.innerJoin('d.document_type', 'dt').innerJoin('d.org_unit', 'ou').leftJoin('d.creator', 'u').withDeleted();
  }

  /** Has a step in this status sitting on a seat that user `userId` holds today */
  static whereStepAtMySeat(qb: SelectQueryBuilder<Document>, stepStatus: string, userId: number) {
    return qb.andWhere(
      `EXISTS (SELECT 1 FROM approval_step s WHERE s.document_id = d.id AND s.status = :stepStatus AND ${MY_SEAT_SQL})`,
      { stepStatus, uid: userId },
    );
  }

  /** User `userId` acted on one of its steps */
  static whereActedBy(qb: SelectQueryBuilder<Document>, userId: number) {
    return qb.andWhere('EXISTS (SELECT 1 FROM approval_step s WHERE s.document_id = d.id AND s.acted_by = :uid)', { uid: userId });
  }

  /** User `userId` was asked for an opinion and has not answered yet */
  static whereOpinionPending(qb: SelectQueryBuilder<Document>, userId: number) {
    return qb.andWhere('EXISTS (SELECT 1 FROM document_opinion o WHERE o.document_id = d.id AND o.user_id = :uid AND o.answered_at IS NULL)', {
      uid: userId,
    });
  }

  /** User `userId` is part of the document (see INVOLVED_SQL). Works on any query where document is aliased as "d" */
  static whereInvolved<T extends ObjectLiteral>(qb: SelectQueryBuilder<T>, userId: number) {
    return qb.andWhere(INVOLVED_SQL, { uid: userId });
  }
}
