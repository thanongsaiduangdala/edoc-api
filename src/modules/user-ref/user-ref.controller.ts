import { Body, Controller, Delete, Get, HttpCode, Param, ParseBoolPipe, ParseIntPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags, OmitType } from '@nestjs/swagger';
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
  @ApiOperation({ summary: 'List users with role, status and current positions (search, filter, page)' })
  findAll(@Query() q: FindUsersDto) {
    return this.service.findAll(q);
  }

  @Get(':id')
  @RequirePermissions('users:read')
  @ApiOperation({ summary: 'One user' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Post()
  @RequirePermissions('users:create')
  @ApiOperation({ summary: 'Add a user. Without password, a temporary one is generated and returned once.' })
  create(@Body() dto: CreateUserRefDto, @CurrentUser() actor: AuthUser) {
    return this.service.create(dto, actor);
  }

  @Patch(':id')
  @RequirePermissions('users:update')
  @ApiOperation({ summary: 'Edit name, email, phone, employee code' })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateUserRefDto) {
    return this.service.update(id, dto);
  }

  @Put(':id/role')
  @RequirePermissions('users:read', 'roles:update')
  @ApiOperation({ summary: "Set the user's role (one per user). role_id null = use the position's role." })
  setRole(@Param('id', ParseIntPipe) id: number, @Body() dto: SetUserRoleDto) {
    return this.service.setRole(id, dto);
  }

  @Post(':id/activate')
  @HttpCode(200)
  @RequirePermissions('users:update')
  @ApiOperation({ summary: 'Activate the account (ເປີດໃຊ້ງານ)' })
  activate(@Param('id', ParseIntPipe) id: number) {
    return this.service.activate(id);
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  @RequirePermissions('users:update')
  @ApiOperation({ summary: 'Deactivate the account (ປິດໃຊ້ງານ). Signs the user out everywhere.' })
  deactivate(@Param('id', ParseIntPipe) id: number, @CurrentUser() actor: AuthUser) {
    return this.service.deactivate(id, actor);
  }

  @Post(':id/unlock')
  @HttpCode(200)
  @RequirePermissions('users:update')
  @ApiOperation({ summary: 'Unlock after too many wrong passwords (ປົດລັອກ)' })
  unlock(@Param('id', ParseIntPipe) id: number) {
    return this.service.unlock(id);
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  @RequirePermissions('users:update')
  @ApiOperation({ summary: 'Set or generate a new password; unlocks and signs the user out' })
  resetPassword(@Param('id', ParseIntPipe) id: number, @Body() dto: ResetPasswordDto) {
    return this.service.resetPassword(id, dto);
  }

  @Delete(':id')
  @RequirePermissions('users:delete')
  @ApiOperation({ summary: 'Delete a user (soft delete: the id stays for history, positions are ended)' })
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() actor: AuthUser) {
    return this.service.remove(id, actor);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('users:delete')
  @ApiOperation({ summary: 'Bring back a deleted user (comes back inactive)' })
  restore(@Param('id', ParseIntPipe) id: number) {
    return this.service.restore(id);
  }

  @Get(':id/positions')
  @RequirePermissions('users:read')
  @ApiQuery({ name: 'all', required: false, type: Boolean, description: 'true = full history' })
  @ApiOperation({ summary: "The user's positions" })
  positions(@Param('id', ParseIntPipe) id: number, @Query('all', new ParseBoolPipe({ optional: true })) all?: boolean) {
    return this.service.positions(id, all ?? false);
  }

  @Post(':id/positions')
  @RequirePermissions('users:update')
  @ApiOperation({ summary: 'Give the user a position (to replace the current holder, use PUT /positions/:id/holder)' })
  addPosition(@Param('id', ParseIntPipe) id: number, @Body() dto: AddUserPositionDto, @CurrentUser() actor: AuthUser) {
    return this.service.addPosition(id, dto, actor);
  }
}
