import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/roles.decorator';
import type { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { CreateUserPositionDto } from '../../dto/create-user-position.dto';
import { EndUserPositionDto, FindUserPositionsDto, UpdateUserPositionDto } from '../../dto/update-user-position.dto';
import { UserPositionService } from './user-position.service';

@ApiTags('User Positions')
@Controller('user-positions')
export class UserPositionController {
  constructor(private readonly service: UserPositionService) {}

  @Get()
  @RequirePermissions('users:read')
  findAll(@Query() q: FindUserPositionsDto) {
    return this.service.findAll(q);
  }

  @Get(':id')
  @RequirePermissions('users:read')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Post()
  @RequirePermissions('users:update')
  create(@Body() dto: CreateUserPositionDto, @CurrentUser() actor: AuthUser) {
    return this.service.create(dto, actor);
  }

  @Patch(':id')
  @RequirePermissions('users:update')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateUserPositionDto) {
    return this.service.update(id, dto);
  }

  @Post(':id/end')
  @RequirePermissions('users:update')
  end(@Param('id', ParseIntPipe) id: number, @Body() dto: EndUserPositionDto) {
    return this.service.end(id, dto);
  }

  @Delete(':id')
  @RequirePermissions('users:delete')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }
}
