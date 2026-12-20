import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type { DocumentType } from './document-type.entity';

export interface TemplateField {
  key: string;
  label: string;
  /** merge = filled by the system ({User_Name}); input = typed by the creator */
  kind: 'merge' | 'input';
  required?: boolean;
}

@Entity('template')
@Index('uq_template_type_version', ['document_type_id', 'version'], { unique: true })
@Index('uq_template_one_active', ['document_type_id'], { unique: true, where: '"is_active"' })
export class Template {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  document_type_id: number;

  @ManyToOne('DocumentType', (t: DocumentType) => t.templates, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'document_type_id' })
  document_type?: DocumentType;

  @Column({ type: 'int', default: 1 })
  version: number;

  /** Layout with merge fields such as {User_Name}, {Position}, {Department}, {Current_Date} */
  @Column({ type: 'text' })
  body: string;

  @Column({ type: 'jsonb', nullable: true })
  fields: TemplateField[] | null;

  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @Column({ type: 'int', nullable: true })
  created_by: number | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
