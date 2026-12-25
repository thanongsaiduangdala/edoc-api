import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import type { Document } from './document.entity';
import type { UserRef } from './user-ref.entity';

/** Prototype: ເບິ່ງຢ່າງດຽວ / ຄຳເຫັນ */
export enum SharePermission {
  VIEW = 'view',
  COMMENT = 'comment',
}

/** A person the creator shared the document with (prototype: ແບ່ງປັນ) */
@Entity('document_access')
@Check('ck_document_access_permission', `"permission" IN ('view','comment')`)
@Index('uq_document_access_document_user', ['document_id', 'user_id'], { unique: true })
@Index('ix_document_access_user', ['user_id'])
export class DocumentAccess {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  document_id: number;

  @ManyToOne('Document', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'document_id' })
  document?: Document;

  @Column({ type: 'int' })
  user_id: number;

  @ManyToOne('UserRef', { createForeignKeyConstraints: false })
  @JoinColumn({ name: 'user_id' })
  user?: UserRef;

  @Column({ type: 'varchar', length: 10 })
  permission: SharePermission;

  @Column({ type: 'int' })
  granted_by: number;

  @CreateDateColumn({ type: 'timestamptz' })
  granted_at: Date;
}
