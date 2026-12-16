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
import { OrgUnitKind } from '../common/enums/user-management.enum';
import type { Position } from './position.entity';

@Entity('org_unit')
@Check('ck_org_unit_kind', `"kind" IN ('hq','department','section','branch','service_unit','committee')`)
@Check('ck_org_unit_not_own_parent', `"parent_id" IS NULL OR "parent_id" <> "id"`)
@Index('uq_org_unit_numbering_code', ['numbering_code'], {
  unique: true,
  where: '"numbering_code" IS NOT NULL',
})
export class OrgUnit {
  @PrimaryGeneratedColumn()
  id: number;

  @Index('ix_org_unit_parent_id')
  @Column({ type: 'int', nullable: true })
  parent_id: number | null;

  @ManyToOne('OrgUnit', (u: OrgUnit) => u.children, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'parent_id' })
  parent?: OrgUnit | null;

  @OneToMany('OrgUnit', (u: OrgUnit) => u.parent)
  children?: OrgUnit[];

  @Index('uq_org_unit_code', { unique: true })
  @Column({ type: 'varchar', length: 10 })
  code: string;

  @Column({ type: 'varchar', length: 10, nullable: true })
  numbering_code: string | null;

  @Column({ type: 'varchar', length: 150 })
  name_lo: string;

  @Column({ type: 'varchar', length: 150, nullable: true })
  name_en: string | null;

  @Column({ type: 'varchar', length: 20 })
  kind: OrgUnitKind;

  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @OneToMany('Position', (p: Position) => p.org_unit)
  positions?: Position[];

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;

  static withParentSummary(qb: SelectQueryBuilder<OrgUnit>) {
    return qb.leftJoin('ou.parent', 'parent').addSelect(['parent.id', 'parent.code', 'parent.name_lo', 'parent.name_en']);
  }
}
