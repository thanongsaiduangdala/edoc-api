import { Body, Controller, Delete, Get, Param, ParseBoolPipe, ParseIntPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/roles.decorator';
import type { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { CreatePositionDto } from '../../dto/create-position.dto';
import { FindPositionsDto, SetPositionHolderDto, UpdatePositionDto } from '../../dto/update-position.dto';
import { PositionService } from './position.service';

@ApiTags('Positions')
@Controller('positions')
export class PositionController {
  constructor(private readonly service: PositionService) {}

  @Get()
  @RequirePermissions('users:read')
  @ApiOperation({ summary: 'List seats with org unit, default role and who holds them today' })
  findAll(@Query() q: FindPositionsDto) {
    return this.service.findAll(q);
  }

  @Get(':id')
  @RequirePermissions('users:read')
  @ApiOperation({ summary: 'One seat' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Get(':id/holders')
  @RequirePermissions('users:read')
  @ApiQuery({ name: 'all', required: false, type: Boolean, description: 'true = full history' })
  @ApiOperation({ summary: 'Who holds (or held) this seat' })
  holders(@Param('id', ParseIntPipe) id: number, @Query('all', new ParseBoolPipe({ optional: true })) all?: boolean) {
    return this.service.holders(id, all ?? false);
  }

  @Post()
  @RequirePermissions('users:create')
  @ApiOperation({ summary: 'Add a seat to an org unit. The default role follows the level unless role_id is given.' })
  create(@Body() dto: CreatePositionDto, @CurrentUser() actor: AuthUser) {
    return this.service.create(dto, actor);
  }

  @Patch(':id')
  @RequirePermissions('users:update')
  @ApiOperation({ summary: 'Edit a seat: title, level, unit, reporting line, default role, active' })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdatePositionDto, @CurrentUser() actor: AuthUser) {
    return this.service.update(id, dto, actor);
  }

  @Put(':id/holder')
  @RequirePermissions('users:update')
  @ApiOperation({ summary: 'Put a person in the seat (ends the current holder unless is_acting)' })
  setHolder(@Param('id', ParseIntPipe) id: number, @Body() dto: SetPositionHolderDto, @CurrentUser() actor: AuthUser) {
    return this.service.setHolder(id, dto, actor);
  }

  @Delete(':id')
  @RequirePermissions('users:delete')
  @ApiOperation({ summary: 'Delete a seat nobody ever held (otherwise deactivate it)' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }
}
