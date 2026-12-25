import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApprovalRuleStep } from '../../models/approval-rule-step.entity';
import { ApprovalRule } from '../../models/approval-rule.entity';
import { ApprovalStep } from '../../models/approval-step.entity';
import { DocumentAccess } from '../../models/document-access.entity';
import { DocumentEvent } from '../../models/document-event.entity';
import { DocumentOpinion } from '../../models/document-opinion.entity';
import { DocumentType } from '../../models/document-type.entity';
import { DocumentVersion } from '../../models/document-version.entity';
import { Document } from '../../models/document.entity';
import { Folder } from '../../models/folder.entity';
import { NumberSequence } from '../../models/number-sequence.entity';
import { OrgUnit } from '../../models/org-unit.entity';
import { Permission } from '../../models/permission.entity';
import { Position } from '../../models/position.entity';
import { Role } from '../../models/role.entity';
import { UserPosition } from '../../models/user-position.entity';
import { Template } from '../../models/template.entity';
import { UserRef } from '../../models/user-ref.entity';

export const ENTITIES = [
  UserRef,
  OrgUnit,
  Position,
  UserPosition,
  Role,
  Permission,
  DocumentType,
  Template,
  ApprovalRule,
  ApprovalRuleStep,
  Folder,
  NumberSequence,
  Document,
  DocumentVersion,
  ApprovalStep,
  DocumentEvent,
  DocumentOpinion,
  DocumentAccess,
];

const typeOrmFeature = TypeOrmModule.forFeature(ENTITIES);

@Module({
  imports: [typeOrmFeature],
  exports: [typeOrmFeature],
})
export class DbModule {}
