import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrgUnit } from '../../models/org-unit.entity';
import { Permission } from '../../models/permission.entity';
import { Position } from '../../models/position.entity';
import { Role } from '../../models/role.entity';
import { UserPosition } from '../../models/user-position.entity';
import { UserRef } from '../../models/user-ref.entity';

export const ENTITIES = [UserRef, OrgUnit, Position, UserPosition, Role, Permission];

const typeOrmFeature = TypeOrmModule.forFeature(ENTITIES);

@Module({
  imports: [typeOrmFeature],
  exports: [typeOrmFeature],
})
export class DbModule {}
