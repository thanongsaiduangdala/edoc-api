import { Body, Controller, Delete, Get, HttpCode, Param, ParseBoolPipe, ParseIntPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiQuery, ApiTags, OmitType } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/roles.decorator';
import type { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { CreateUserPositionDto } from '../../dto/create-user-position.dto';
import { CreateUserRefDto } from '../../dto/create-user-ref.dto';
import { FindUsersDto, ResetPasswordDto, SetUserRoleDto, UpdateUserRefDto } from '../../dto/update-user-ref.dto';
import { UserRefService } from './user-ref.service';

class AddUserPositionDto extends OmitType(CreateUserPositionDto, ['user_id'] as const) {}

@ApiTags('Users')
@Controller('users')
export class UserRefController {
  constructor(private readonly service: UserRefService) {}

  @Get()
  @RequirePermissions('users:read')
  findAll(@Query() q: FindUsersDto) {
    return this.service.findAll(q);
  }

  @Get(':id')
  @RequirePermissions('users:read')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Post()
  @RequirePermissions('users:create')
  create(@Body() dto: CreateUserRefDto, @CurrentUser() actor: AuthUser) {
    return this.service.create(dto, actor);
  }

  @Patch(':id')
  @RequirePermissions('users:update')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateUserRefDto) {
    return this.service.update(id, dto);
  }

  @Put(':id/role')
  @RequirePermissions('users:read', 'roles:update')
  setRole(@Param('id', ParseIntPipe) id: number, @Body() dto: SetUserRoleDto) {
    return this.service.setRole(id, dto);
  }

  @Post(':id/activate')
  @HttpCode(200)
  @RequirePermissions('users:update')
  activate(@Param('id', ParseIntPipe) id: number) {
    return this.service.activate(id);
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  @RequirePermissions('users:update')
  deactivate(@Param('id', ParseIntPipe) id: number, @CurrentUser() actor: AuthUser) {
    return this.service.deactivate(id, actor);
  }

  @Post(':id/unlock')
  @HttpCode(200)
  @RequirePermissions('users:update')
  unlock(@Param('id', ParseIntPipe) id: number) {
    return this.service.unlock(id);
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  @RequirePermissions('users:update')
  resetPassword(@Param('id', ParseIntPipe) id: number, @Body() dto: ResetPasswordDto) {
    return this.service.resetPassword(id, dto);
  }

  @Delete(':id')
  @RequirePermissions('users:delete')
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() actor: AuthUser) {
    return this.service.remove(id, actor);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('users:delete')
  restore(@Param('id', ParseIntPipe) id: number) {
    return this.service.restore(id);
  }

  @Get(':id/positions')
  @RequirePermissions('users:read')
  @ApiQuery({ name: 'all', required: false, type: Boolean, description: 'true = full history' })
  positions(@Param('id', ParseIntPipe) id: number, @Query('all', new ParseBoolPipe({ optional: true })) all?: boolean) {
    return this.service.positions(id, all ?? false);
  }

  @Post(':id/positions')
  @RequirePermissions('users:update')
  addPosition(@Param('id', ParseIntPipe) id: number, @Body() dto: AddUserPositionDto, @CurrentUser() actor: AuthUser) {
    return this.service.addPosition(id, dto, actor);
  }
}
