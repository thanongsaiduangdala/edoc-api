import {
  Brackets,
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  SelectQueryBuilder,
  UpdateDateColumn,
} from 'typeorm';
import { AuthSource } from '../common/enums/user-management.enum';
import { roleHasPermissionSql, type Role } from './role.entity';
import { HELD_TODAY_SQL, type UserPosition } from './user-position.entity';

export const EFFECTIVE_ROLE_SQL = `COALESCE(u.role_id, (
  SELECT p.role_id FROM user_position up
  JOIN position p ON p.id = up.position_id
  WHERE up.user_id = u.id
    AND ${HELD_TODAY_SQL}
    AND p.is_active AND p.role_id IS NOT NULL
  ORDER BY up.is_primary DESC, up.is_acting ASC, up.start_date DESC, up.id DESC
  LIMIT 1))`;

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

  static whereEffectiveRole(qb: SelectQueryBuilder<UserRef>, roleId: number) {
    return qb.andWhere(`${EFFECTIVE_ROLE_SQL} = :rid`, { rid: roleId });
  }

  static whereInOrgUnit(qb: SelectQueryBuilder<UserRef>, orgUnitId: number) {
    return qb.andWhere(
      `EXISTS (SELECT 1 FROM user_position up
               JOIN position p ON p.id = up.position_id
               WHERE up.user_id = u.id AND p.org_unit_id = :ou AND ${HELD_TODAY_SQL})`,
      { ou: orgUnitId },
    );
  }

  static whereSearch(qb: SelectQueryBuilder<UserRef>, search: string) {
    const s = `%${search}%`;
    return qb.andWhere(
      new Brackets((w) =>
        w
          .where('u.full_name ILIKE :s', { s })
          .orWhere('u.display_name ILIKE :s', { s })
          .orWhere('u.email ILIKE :s', { s })
          .orWhere('u.phone ILIKE :s', { s })
          .orWhere('u.employee_code ILIKE :s', { s })
          .orWhere(
            `EXISTS (SELECT 1 FROM user_position up
                     JOIN position p ON p.id = up.position_id
                     JOIN org_unit ou ON ou.id = p.org_unit_id
                     WHERE up.user_id = u.id AND ${HELD_TODAY_SQL}
                       AND (p.title ILIKE :s OR ou.name_lo ILIKE :s OR ou.name_en ILIKE :s))`,
            { s },
          ),
      ),
    );
  }

  /** Selects only `id` and the effective role (as "role_id"); read with getRawMany */
  static selectEffectiveRole(qb: SelectQueryBuilder<UserRef>) {
    return qb.select('u.id', 'id').addSelect(EFFECTIVE_ROLE_SQL, 'role_id');
  }

  /** Active people whose effective role holds permission `key` (and, when given, enough clearance) */
  static whereHasPermission(qb: SelectQueryBuilder<UserRef>, key: string, clearance = 0) {
    return qb
      .innerJoin('role', 'r', `r.id = ${EFFECTIVE_ROLE_SQL}`)
      .andWhere('u.is_active = true AND r.clearance >= :clearance', { clearance })
      .andWhere(roleHasPermissionSql('r.id', ':permKey'), { permKey: key });
  }

  /** Active, unlocked people whose effective role holds permission `key` */
  static whereActiveUnlockedWithPermission(qb: SelectQueryBuilder<UserRef>, key: string) {
    return qb
      .andWhere('u.is_active = true AND u.is_locked = false')
      .andWhere(roleHasPermissionSql(EFFECTIVE_ROLE_SQL, ':permKey'), { permKey: key });
  }
}
