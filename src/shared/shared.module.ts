import { Global, Module } from '@nestjs/common';
import { DbModule } from '../common/db/db.module';
import { JwtUtilsService } from '../common/jwt/jwt-utils.service';
import { OrgUnitRepository } from '../repositories/org-unit.repository';
import { PermissionRepository } from '../repositories/permission.repository';
import { PositionRepository } from '../repositories/position.repository';
import { RoleRepository } from '../repositories/role.repository';
import { UserPositionRepository } from '../repositories/user-position.repository';
import { UserRefRepository } from '../repositories/user-ref.repository';
import { AccessService } from './access.service';

const providers = [
  UserRefRepository,
  OrgUnitRepository,
  PositionRepository,
  UserPositionRepository,
  RoleRepository,
  PermissionRepository,
  JwtUtilsService,
  AccessService,
];

@Global()
@Module({
  imports: [DbModule],
  providers,
  exports: [...providers, DbModule],
})
export class SharedModule {}
