import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/roles.decorator';
import { CreateApprovalRuleDto } from '../../dto/create-approval-rule.dto';
import { UpdateApprovalRuleDto } from '../../dto/update-approval-rule.dto';
import { ApprovalRuleService } from './approval-rule.service';

@ApiTags('Approval rules')
@Controller('approval-rules')
export class ApprovalRuleController {
  constructor(private readonly service: ApprovalRuleService) {}

  @Get()
  @RequirePermissions('forms:read')
  @ApiOperation({ summary: 'ສາຍອະນຸມັດ: every rule with its steps' })
  @ApiQuery({ name: 'search', required: false })
  findAll(@Query('search') search?: string) {
    return this.service.findAll(search);
  }

  @Get(':id')
  @RequirePermissions('forms:read')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Post()
  @RequirePermissions('forms:create')
  create(@Body() dto: CreateApprovalRuleDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('forms:update')
  @ApiOperation({ summary: 'Change a rule. Sending steps replaces all of its steps' })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateApprovalRuleDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @RequirePermissions('forms:delete')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }
}
