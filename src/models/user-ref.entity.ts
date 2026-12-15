import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { AuthSource } from '../common/enums/user-management.enum';
import type { Role } from './role.entity';
import type { UserPosition } from './user-position.entity';

@Entity('user_ref')
@Index('uq_user_ref_email', ['email'], { unique: true, where: '"email" IS NOT NULL AND "deleted_at" IS NULL' })
@Index('uq_user_ref_employee_code', ['employee_code'], {
  unique: true,
  where: '"employee_code" IS NOT NULL AND "deleted_at" IS NULL',
})
@Index('uq_user_ref_external_id', ['external_id'], {
  unique: true,
  where: '"external_id" IS NOT NULL AND "deleted_at" IS NULL',
})
export class UserRef {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 50, nullable: true })
  employee_code: string | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  external_id: string | null;

  @Column({ type: 'varchar', length: 150 })
  full_name: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  display_name: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  email: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true, select: false })
  password_hash: string | null;

  @Column({ type: 'varchar', length: 10, default: AuthSource.LOCAL })
  auth_source: AuthSource;

  @Index('ix_user_ref_role_id')
  @Column({ type: 'int', nullable: true })
  role_id: number | null;

  @ManyToOne('Role', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'role_id' })
  role?: Role | null;

  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @Column({ type: 'boolean', default: false })
  is_locked: boolean;

  @Column({ type: 'smallint', default: 0 })
  failed_login_count: number;

  @Column({ type: 'timestamptz', nullable: true })
  locked_at: Date | null;

  @Column({ type: 'boolean', default: false })
  must_change_password: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  last_login_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  password_changed_at: Date | null;

  @Column({ type: 'int', default: 0, select: false })
  token_version: number;

  @Column({ type: 'timestamptz', nullable: true })
  synced_at: Date | null;

  @OneToMany('UserPosition', (up: UserPosition) => up.user)
  positions?: UserPosition[];

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;

  @DeleteDateColumn({ type: 'timestamptz', nullable: true })
  deleted_at: Date | null;
}
