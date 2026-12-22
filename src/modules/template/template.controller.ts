import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { CreateFormDto } from '../../dto/create-template.dto';
import { UpdateFormDto } from '../../dto/update-template.dto';
import { TemplateService } from './template.service';

@ApiTags('Forms')
@Controller('forms')
export class TemplateController {
  constructor(private readonly service: TemplateService) {}

  @Get()
  @RequirePermissions('forms:read')
  @ApiOperation({ summary: 'ແບບຟອມ: every form (active or not) with its active template' })
  @ApiQuery({ name: 'search', required: false })
  findAll(@Query('search') search?: string) {
    return this.service.findAll(search);
  }

  @Get(':id')
  @RequirePermissions('forms:read')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Get(':id/versions')
  @RequirePermissions('forms:read')
  @ApiOperation({ summary: 'Every saved version of the template' })
  versions(@Param('id', ParseIntPipe) id: number) {
    return this.service.versions(id);
  }

  @Post()
  @RequirePermissions('forms:create')
  create(@Body() dto: CreateFormDto, @CurrentUser() actor: AuthUser) {
    return this.service.create(dto, actor);
  }

  @Patch(':id')
  @RequirePermissions('forms:update')
  @ApiOperation({ summary: 'Change a form. A new body or fields saves a new template version' })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateFormDto, @CurrentUser() actor: AuthUser) {
    return this.service.update(id, dto, actor);
  }

  @Delete(':id')
  @RequirePermissions('forms:delete')
  @ApiOperation({ summary: 'Delete a form that was never used. Used forms are deactivated with PATCH is_active=false' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }
}
