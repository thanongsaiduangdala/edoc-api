import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type { OrgUnit } from './org-unit.entity';

@Entity('folder')
@Check('ck_folder_not_own_parent', `"parent_id" IS NULL OR "parent_id" <> "id"`)
export class Folder {
  @PrimaryGeneratedColumn()
  id: number;

  @Index('ix_folder_parent_id')
  @Column({ type: 'int', nullable: true })
  parent_id: number | null;

  @ManyToOne('Folder', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'parent_id' })
  parent?: Folder | null;

  /** Owner unit. Null for a shared folder */
  @Column({ type: 'int', nullable: true })
  org_unit_id: number | null;

  @ManyToOne('OrgUnit', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'org_unit_id' })
  org_unit?: OrgUnit | null;

  @Column({ type: 'varchar', length: 150 })
  name_lo: string;

  @Column({ type: 'varchar', length: 150, nullable: true })
  name_en: string | null;

  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @Index('ix_folder_created_by')
  @Column({ type: 'int', nullable: true })
  created_by: number | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
