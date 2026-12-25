import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, SelectQueryBuilder } from 'typeorm';
import type { Document } from './document.entity';

export enum DocumentEventKind {
  SUBMIT = 'submit',
  APPROVE = 'approve',
  REJECT = 'reject',
  /** back to the author */
  RETURN = 'return',
  /** back to the step before */
  STEP_BACK = 'step_back',
  /** a step was handed to another seat */
  REASSIGN = 'reassign',
  COMMENT = 'comment',
  OPINION_ASK = 'opinion_ask',
  OPINION = 'opinion',
  /** the creator changed who it is shared with */
  SHARE = 'share',
}

/**
 * What happened to a document (prototype: ເສັ້ນເວລາ and ຄຳເຫັນ). Insert-only.
 * Name and seat are copied, so the history still shows who the person was at that moment.
 */
@Entity('document_event')
@Check(
  'ck_document_event_kind_v2', // sync compares checks by name only: rename it when the rule changes
  `"kind" IN ('submit','approve','reject','return','step_back','reassign','comment','opinion_ask','opinion','share')`,
)
@Index('ix_document_event_document', ['document_id', 'id'])
export class DocumentEvent {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  document_id: number;

  @ManyToOne('Document', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'document_id' })
  document?: Document;

  @Column({ type: 'varchar', length: 15 })
  kind: DocumentEventKind;

  @Column({ type: 'varchar', length: 10, nullable: true })
  version_label: string | null;

  @Column({ type: 'int', nullable: true })
  step_id: number | null;

  @Column({ type: 'int' })
  user_id: number;

  @Column({ type: 'varchar', length: 150 })
  user_name: string;

  @Column({ type: 'varchar', length: 150, nullable: true })
  position_title: string | null;

  /** the person or seat the action was aimed at */
  @Column({ type: 'varchar', length: 300, nullable: true })
  target: string | null;

  @Column({ type: 'text', nullable: true })
  text: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  // ---------- Links (joins). Expect document_event to be aliased as "e". ----------

  /** document_event → document (as "d"): flat rows for the activity feed, read with getRawMany */
  static withDocumentSummary(qb: SelectQueryBuilder<DocumentEvent>) {
    return qb
      .select('e.id', 'id')
      .addSelect('e.kind', 'kind')
      .addSelect('e.user_name', 'user_name')
      .addSelect('e.target', 'target')
      .addSelect('e.created_at', 'created_at')
      .addSelect('d.id', 'document_id')
      .addSelect('d.title', 'title')
      .addSelect('d.doc_number', 'doc_number')
      .innerJoin('e.document', 'd');
  }
}
