import { Body, Controller, Get, HttpCode, ParseBoolPipe, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/roles.decorator';
import { HrmsSyncDto } from '../../dto/hrms-sync.dto';
import { HrmsService } from './hrms.service';

@ApiTags('HRMS')
@Controller('hrms')
export class HrmsController {
  constructor(private readonly service: HrmsService) {}

  @Get('status')
  @RequirePermissions('users:read')
  @ApiOperation({ summary: 'Whether a pull URL is set, and the result of the last sync' })
  status() {
    return this.service.status();
  }

  @Post('sync')
  @HttpCode(200)
  @RequirePermissions('users:create', 'users:update', 'roles:update')
  @ApiOperation({
    summary: 'Push an HRMS export: units, seats and people (transfers, acting, leavers). Use dry_run to preview.',
  })
  sync(@Body() dto: HrmsSyncDto) {
    return this.service.sync(dto);
  }

  @Post('pull')
  @HttpCode(200)
  @RequirePermissions('users:create', 'users:update', 'roles:update')
  @ApiQuery({ name: 'dry_run', required: false, type: Boolean })
  @ApiOperation({ summary: 'Fetch the export from HRMS_API_URL and sync it (ດຶງຂໍ້ມູນ HRMS)' })
  pull(@Query('dry_run', new ParseBoolPipe({ optional: true })) dryRun?: boolean) {
    return this.service.pull(dryRun ?? false);
  }
}
