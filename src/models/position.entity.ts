import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  SelectQueryBuilder,
  UpdateDateColumn,
} from 'typeorm';
import type { OrgUnit } from './org-unit.entity';
import type { Role } from './role.entity';
import { HELD_TODAY_SQL, type UserPosition } from './user-position.entity';

@Entity('position')
@Check('ck_position_not_own_manager', `"reports_to_position_id" IS NULL OR "reports_to_position_id" <> "id"`)
@Check('ck_position_level', `"level" BETWEEN 0 AND 4`)
export class Position {
  @PrimaryGeneratedColumn()
  id: number;

  @Index('ix_position_org_unit_id')
  @Column({ type: 'int' })
  org_unit_id: number;

  @ManyToOne('OrgUnit', (u: OrgUnit) => u.positions, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'org_unit_id' })
  org_unit?: OrgUnit;

  @Index('uq_position_code', { unique: true })
  @Column({ type: 'varchar', length: 20 })
  code: string;

  @Index('ix_position_reports_to')
  @Column({ type: 'int', nullable: true })
  reports_to_position_id: number | null;

  @ManyToOne('Position', { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'reports_to_position_id' })
  reports_to?: Position | null;

  @Column({ type: 'varchar', length: 150 })
  title: string;

  @Column({ type: 'smallint' })
  level: number;

  @Column({ type: 'boolean', default: false })
  is_c_level: boolean;

  @Index('ix_position_role_id')
  @Column({ type: 'int', nullable: true })
  role_id: number | null;

  @ManyToOne('Role', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'role_id' })
  role?: Role | null;

  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @OneToMany('UserPosition', (up: UserPosition) => up.position)
  holders?: UserPosition[];

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;

  static withDetails(qb: SelectQueryBuilder<Position>) {
    return qb
      .innerJoinAndSelect('p.org_unit', 'ou')
      .leftJoinAndSelect('p.role', 'r')
      .leftJoinAndSelect('p.reports_to', 'rt');
  }

  static whereVacant(qb: SelectQueryBuilder<Position>, vacant: boolean) {
    return qb.andWhere(
      `${vacant ? 'NOT ' : ''}EXISTS (SELECT 1 FROM user_position up WHERE up.position_id = p.id AND ${HELD_TODAY_SQL})`,
    );
  }

  /** position → org_unit (as "ou") only */
  static withOrgUnit(qb: SelectQueryBuilder<Position>) {
    return qb.innerJoinAndSelect('p.org_unit', 'ou');
  }

  /** Active seats of these levels (the ones that can sign a route) */
  static whereApproverLevels(qb: SelectQueryBuilder<Position>, levels: number[]) {
    return qb.andWhere('p.is_active = true AND p.level IN (:...lv)', { lv: levels });
  }
}
