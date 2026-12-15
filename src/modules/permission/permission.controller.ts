import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/roles.decorator';
import { CreatePermissionDto } from '../../dto/role.dto';
import { PermissionService } from './permission.service';

@ApiTags('Permissions')
@Controller('permissions')
export class PermissionController {
  constructor(private readonly service: PermissionService) {}

  @Get()
  @RequirePermissions('roles:read')
  @ApiOperation({ summary: 'Every permission ("<module>:<action>")' })
  findAll() {
    return this.service.findAll();
  }

  @Get('matrix')
  @RequirePermissions('roles:read')
  @ApiOperation({ summary: 'Modules x actions, for the role editor matrix' })
  matrix() {
    return this.service.matrix();
  }

  @Post()
  @RequirePermissions('roles:create')
  @ApiOperation({ summary: 'Add a custom permission (for a new module or action)' })
  create(@Body() dto: CreatePermissionDto) {
    return this.service.create(dto);
  }

  @Delete(':id')
  @RequirePermissions('roles:delete')
  @ApiOperation({ summary: 'Delete a custom permission' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }
}
