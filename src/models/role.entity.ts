import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinTable,
  ManyToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { Permission } from './permission.entity';

export const roleHasPermissionSql = (roleIdSql: string, keyParam: string) => `EXISTS (
  SELECT 1 FROM role_permission rp
  JOIN permission pm ON pm.id = rp.permission_id
  WHERE pm.key = ${keyParam} AND rp.role_id = ${roleIdSql})`;

@Entity('role')
@Check('ck_role_clearance', `"clearance" BETWEEN 0 AND 3`)
export class Role {
  @PrimaryGeneratedColumn()
  id: number;

  @Index('uq_role_code', { unique: true })
  @Column({ type: 'varchar', length: 30 })
  code: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 300, nullable: true })
  description: string | null;

  @Column({ type: 'smallint', default: 1 })
  clearance: number;

  @Column({ type: 'boolean', default: false })
  mfa_required: boolean;

  @Column({ type: 'boolean', default: false })
  is_system: boolean;

  @Column({ type: 'smallint', default: 100 })
  sort_order: number;

  @ManyToMany('Permission', (p: Permission) => p.roles)
  @JoinTable({
    name: 'role_permission',
    joinColumn: { name: 'role_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'permission_id', referencedColumnName: 'id' },
  })
  permissions?: Permission[];

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
