import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/roles.decorator';
import { CreatePermissionDto } from '../../dto/role.dto';
import { PermissionService } from './permission.service';

@ApiTags('Permissions')
@Controller('permissions')
export class PermissionController {
  constructor(private readonly service: PermissionService) {}

  @Get()
  @RequirePermissions('roles:read')
  findAll() {
    return this.service.findAll();
  }

  @Get('matrix')
  @RequirePermissions('roles:read')
  matrix() {
    return this.service.matrix();
  }

  @Post()
  @RequirePermissions('roles:create')
  create(@Body() dto: CreatePermissionDto) {
    return this.service.create(dto);
  }

  @Delete(':id')
  @RequirePermissions('roles:delete')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }
}
