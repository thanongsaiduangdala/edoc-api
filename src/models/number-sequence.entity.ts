import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('number_sequence')
@Index('uq_number_sequence', ['org_unit_id', 'document_type_id', 'year'], { unique: true })
export class NumberSequence {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  org_unit_id: number;

  @Column({ type: 'int' })
  document_type_id: number;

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
