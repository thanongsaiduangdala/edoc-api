import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/roles.decorator';
import type { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { DashboardService } from './dashboard.service';

@ApiTags('Dashboard')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly service: DashboardService) {}

  @Get()
  @RequirePermissions('docs:read')
  @ApiOperation({ summary: 'Your work, counts per unit (your unit, or every unit for the board) and recent activity' })
  summary(@CurrentUser() actor: AuthUser) {
    return this.service.summary(actor);
  }
}
