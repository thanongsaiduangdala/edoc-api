import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  SelectQueryBuilder,
  UpdateDateColumn,
} from 'typeorm';
import { PositionSource } from '../common/enums/user-management.enum';
import type { Position } from './position.entity';
import type { UserRef } from './user-ref.entity';

export const HELD_TODAY_SQL = `up.start_date <= CURRENT_DATE AND (up.end_date IS NULL OR up.end_date >= CURRENT_DATE)`;

@Entity('user_position')
@Check('ck_user_position_dates', `"end_date" IS NULL OR "end_date" >= "start_date"`)
@Check('ck_user_position_source', `"source" IN ('hrms','manual')`)
@Index('ix_user_position_user_end', ['user_id', 'end_date'])
export class UserPosition {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  user_id: number;

  @ManyToOne('UserRef', (u: UserRef) => u.positions, { createForeignKeyConstraints: false })
  @JoinColumn({ name: 'user_id' })
  user?: UserRef;

  @Index('ix_user_position_position_id')
  @Column({ type: 'int' })
  position_id: number;

  @ManyToOne('Position', (p: Position) => p.holders, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'position_id' })
  position?: Position;

  @Column({ type: 'date' })
  start_date: string;

  @Column({ type: 'date', nullable: true })
  end_date: string | null;

  @Column({ type: 'boolean', default: true })
  is_primary: boolean;

  @Column({ type: 'boolean', default: false })
  is_acting: boolean;

  @Column({ type: 'varchar', length: 10, default: PositionSource.MANUAL })
  source: PositionSource;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;

  // ---------- Links (joins). Expect user_position to be aliased as "up". ----------

  /** user_position → position (as "p") → org_unit (as "ou") */
  static withPositionAndOrgUnit(qb: SelectQueryBuilder<UserPosition>) {
    return qb.innerJoinAndSelect('up.position', 'p').innerJoinAndSelect('p.org_unit', 'ou');
  }

  /** user_position → user_ref (as "u"): only the summary fields, deleted users included */
  static withUserSummary(qb: SelectQueryBuilder<UserPosition>, fields: string[] = ['id', 'full_name', 'display_name', 'email']) {
    return qb
      .leftJoin('up.user', 'u')
      .addSelect(fields.map((f) => `u.${f}`))
      .withDeleted();
  }

  /** Only rows held today */
  static whereHeldToday(qb: SelectQueryBuilder<UserPosition>) {
    return qb.andWhere(HELD_TODAY_SQL);
  }

  /** Active seats user `userId` holds today (with position and org unit), primary first */
  static whereMyActiveSeats(qb: SelectQueryBuilder<UserPosition>, userId: number) {
    return UserPosition.whereHeldToday(UserPosition.withPositionAndOrgUnit(qb).where('up.user_id = :uid', { uid: userId }))
      .andWhere('p.is_active = true')
      .orderBy('up.is_primary', 'DESC')
      .addOrderBy('up.is_acting', 'ASC')
      .addOrderBy('up.start_date', 'DESC');
  }

  /** Seats held today by these users; the primary seat comes last so it wins when put in a map */
  static wherePrimarySeatsOf(qb: SelectQueryBuilder<UserPosition>, userIds: number[]) {
    return UserPosition.whereHeldToday(UserPosition.withPositionAndOrgUnit(qb).where('up.user_id IN (:...ids)', { ids: userIds })).orderBy(
      'up.is_primary',
      'ASC',
    );
  }

  /** Active people holding these seats today (user summary only), acting holders last */
  static whereHoldersOf(qb: SelectQueryBuilder<UserPosition>, positionIds: number[]) {
    return UserPosition.whereHeldToday(UserPosition.withUserSummary(qb).where('up.position_id IN (:...ids)', { ids: positionIds }))
      .andWhere('u.deleted_at IS NULL AND u.is_active = true')
      .orderBy('up.is_acting', 'ASC');
  }
}
