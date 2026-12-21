import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import type { Document } from './document.entity';
import type { UserRef } from './user-ref.entity';

/** An approver asked this person for an opinion (prototype: ຂໍຄວາມເຫັນ). It also lets them open the document. */
@Entity('document_opinion')
@Index('ix_document_opinion_user', ['user_id', 'answered_at'])
@Index('ix_document_opinion_document', ['document_id'])
export class DocumentOpinion {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  document_id: number;

  @ManyToOne('Document', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'document_id' })
  document?: Document;

  @Column({ type: 'int' })
  user_id: number;

  @ManyToOne('UserRef', { createForeignKeyConstraints: false })
  @JoinColumn({ name: 'user_id' })
  user?: UserRef;

  @Column({ type: 'int' })
  asked_by: number;

  @Column({ type: 'varchar', length: 150 })
  asked_by_name: string;

  @Column({ type: 'text', nullable: true })
  question: string | null;

  @Column({ type: 'text', nullable: true })
  answer: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  answered_at: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;
}
