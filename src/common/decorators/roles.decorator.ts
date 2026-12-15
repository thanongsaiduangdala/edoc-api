import { applyDecorators, SetMetadata } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiUnauthorizedResponse } from '@nestjs/swagger';

export const PERMISSIONS_KEY = 'edoc:permissions';

export const RequirePermissions = (...permissions: string[]) =>
  applyDecorators(
    SetMetadata(PERMISSIONS_KEY, permissions),
    ApiBearerAuth(),
    ApiUnauthorizedResponse({ description: 'No token, or the token is invalid or expired' }),
    ApiForbiddenResponse({ description: `Needs permission: ${permissions.join(', ')}` }),
  );
