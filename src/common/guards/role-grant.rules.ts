import { ForbiddenException } from '@nestjs/common';
import { ROLE_MANAGER_PERMISSION } from '../constants/permission-catalog';
import type { AuthUser } from '../interfaces/jwt-payload.interface';

export function assertCanGrantRoles(actor: AuthUser, setsRole: boolean, adminLevel: boolean) {
  if ((setsRole || adminLevel) && !actor.permissions.includes(ROLE_MANAGER_PERMISSION)) {
    throw new ForbiddenException(
      `Setting a position's role or making a level-0 (admin) position needs the ${ROLE_MANAGER_PERMISSION} permission`,
    );
  }
}

export function assertNotSelfAssign(actor: AuthUser, userId: number) {
  if (userId === actor.id && !actor.permissions.includes(ROLE_MANAGER_PERMISSION)) {
    throw new ForbiddenException(`Giving yourself a position needs the ${ROLE_MANAGER_PERMISSION} permission`);
  }
}
