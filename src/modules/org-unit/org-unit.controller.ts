import { Body, Controller, Delete, Get, Param, ParseBoolPipe, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/roles.decorator';
import type { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { CreateOrgUnitDto } from '../../dto/create-org-unit.dto';
import { CreateUnitPositionDto } from '../../dto/create-position.dto';
import { FindOrgUnitsDto, UpdateOrgUnitDto } from '../../dto/update-org-unit.dto';
import { OrgUnitService } from './org-unit.service';

@ApiTags('Org Units')
@Controller('org-units')
export class OrgUnitController {
  constructor(private readonly service: OrgUnitService) {}

  @Get()
  @RequirePermissions('users:read')
  findAll(@Query() q: FindOrgUnitsDto) {
    return this.service.findAll(q);
  }

  @Get('tree')
  @RequirePermissions('users:read')
  @ApiQuery({ name: 'include_positions', required: false, type: Boolean, description: 'Add seats and their holders to each unit' })
  @ApiQuery({ name: 'include_inactive', required: false, type: Boolean })
  tree(
    @Query('include_positions', new ParseBoolPipe({ optional: true })) includePositions?: boolean,
    @Query('include_inactive', new ParseBoolPipe({ optional: true })) includeInactive?: boolean,
  ) {
    return this.service.tree(includePositions ?? false, includeInactive ?? true);
  }

  @Get(':id')
  @RequirePermissions('users:read')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Post()
  @RequirePermissions('users:create')
  create(@Body() dto: CreateOrgUnitDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('users:update')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateOrgUnitDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @RequirePermissions('users:delete')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }

  @Get(':id/positions')
  @RequirePermissions('users:read')
  positions(@Param('id', ParseIntPipe) id: number) {
    return this.service.positionsOf(id);
  }

  @Post(':id/positions')
  @RequirePermissions('users:create')
  addPosition(@Param('id', ParseIntPipe) id: number, @Body() dto: CreateUnitPositionDto, @CurrentUser() actor: AuthUser) {
    return this.service.addPosition(id, dto, actor);
  }
}
