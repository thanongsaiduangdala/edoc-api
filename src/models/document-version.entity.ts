import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type { Document } from './document.entity';

@Entity('document_version')
@Index('uq_document_version_no', ['document_id', 'version_no'], { unique: true })
export class DocumentVersion {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  document_id: number;

  @ManyToOne('Document', (d: Document) => d.versions, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'document_id' })
  document?: Document;

  @Column({ type: 'int' })
  version_no: number;

  /** v0.1 for drafts up to v1.0 when approved */
  @Column({ type: 'varchar', length: 10 })
  version_label: string;

  @Column({ type: 'text', default: '' })
  content: string;

  @Column({ type: 'text', nullable: true })
  change_note: string | null;

  @Column({ type: 'int' })
  edited_by: number;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;

  static label(versionNo: number) {
    return `v0.${versionNo}`;
  }
}
