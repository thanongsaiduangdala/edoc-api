import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { PositionSource } from '../common/enums/user-management.enum';
import type { Position } from './position.entity';
import type { UserRef } from './user-ref.entity';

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
}
