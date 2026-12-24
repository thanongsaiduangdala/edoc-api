import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type { DocumentType } from './document-type.entity';
import type { OrgUnit } from './org-unit.entity';

@Entity('number_sequence')
@Index('uq_number_sequence', ['org_unit_id', 'document_type_id', 'year'], { unique: true })
export class NumberSequence {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  org_unit_id: number;

  @ManyToOne('OrgUnit', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'org_unit_id' })
  org_unit?: OrgUnit;

  @Column({ type: 'int' })
  document_type_id: number;

  @ManyToOne('DocumentType', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'document_type_id' })
  document_type?: DocumentType;

  @Column({ type: 'smallint' })
  year: number;

  /** Incremented inside a transaction with a row lock */
  @Column({ type: 'int', default: 0 })
  last_number: number;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
