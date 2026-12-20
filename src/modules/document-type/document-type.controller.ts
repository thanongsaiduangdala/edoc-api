import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/roles.decorator';
import { DocumentTypeService } from './document-type.service';

@ApiTags('Document types')
@Controller('document-types')
export class DocumentTypeController {
  constructor(private readonly service: DocumentTypeService) {}

  @Get()
  @RequirePermissions('docs:read')
  @ApiOperation({ summary: 'Active document types (ແບບຟອມ) with their active template' })
  findAll() {
    return this.service.findActive();
  }

  @Get(':id')
  @RequirePermissions('docs:read')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }
}
