import { Body, Controller, Delete, Get, Param, ParseBoolPipe, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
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
  @ApiOperation({ summary: 'List org units (flat, paged)' })
  findAll(@Query() q: FindOrgUnitsDto) {
    return this.service.findAll(q);
  }

  @Get('tree')
  @RequirePermissions('users:read')
  @ApiQuery({ name: 'include_positions', required: false, type: Boolean, description: 'Add seats and their holders to each unit' })
  @ApiQuery({ name: 'include_inactive', required: false, type: Boolean })
  @ApiOperation({ summary: 'The org chart as a tree (ຜັງໂຄງສ້າງການຈັດຕັ້ງ)' })
  tree(
    @Query('include_positions', new ParseBoolPipe({ optional: true })) includePositions?: boolean,
    @Query('include_inactive', new ParseBoolPipe({ optional: true })) includeInactive?: boolean,
  ) {
    return this.service.tree(includePositions ?? false, includeInactive ?? true);
  }

  @Get(':id')
  @RequirePermissions('users:read')
  @ApiOperation({ summary: 'One unit with its parent, sub-units and seats' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Post()
  @RequirePermissions('users:create')
  @ApiOperation({ summary: 'Add an org unit' })
  create(@Body() dto: CreateOrgUnitDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('users:update')
  @ApiOperation({ summary: 'Edit an org unit (move it, rename, deactivate)' })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateOrgUnitDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @RequirePermissions('users:delete')
  @ApiOperation({ summary: 'Delete an empty org unit' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }

  @Get(':id/positions')
  @RequirePermissions('users:read')
  @ApiOperation({ summary: 'Seats in this unit, with holders' })
  positions(@Param('id', ParseIntPipe) id: number) {
    return this.service.positionsOf(id);
  }

  @Post(':id/positions')
  @RequirePermissions('users:create')
  @ApiOperation({ summary: 'Add a seat to this unit (Org Unit -> Position)' })
  addPosition(@Param('id', ParseIntPipe) id: number, @Body() dto: CreateUnitPositionDto, @CurrentUser() actor: AuthUser) {
    return this.service.addPosition(id, dto, actor);
  }
}
