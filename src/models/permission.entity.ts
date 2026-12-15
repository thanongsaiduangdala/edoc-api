import { Column, CreateDateColumn, Entity, Index, ManyToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type { Role } from './role.entity';

@Entity('permission')
export class Permission {
  @PrimaryGeneratedColumn()
  id: number;

  @Index('uq_permission_key', { unique: true })
  @Column({ type: 'varchar', length: 60 })
  key: string;

  @Column({ type: 'varchar', length: 30 })
  module: string;

  @Column({ type: 'varchar', length: 30 })
  action: string;

  @Column({ type: 'varchar', length: 100 })
  module_name_lo: string;

  @Column({ type: 'varchar', length: 100 })
  module_name_en: string;

  @Column({ type: 'varchar', length: 100 })
  action_name_lo: string;

  @Column({ type: 'varchar', length: 100 })
  action_name_en: string;

  @Column({ type: 'boolean', default: false })
  is_system: boolean;

  @Column({ type: 'smallint', default: 100 })
  sort_order: number;

  @ManyToMany('Role', (r: Role) => r.permissions)
  roles?: Role[];

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
