import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/roles.decorator';
import type { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { withMessage } from '../../common/Interceptors/response.interceptor';
import { SetSharesDto } from '../../dto/create-document-access.dto';
import { CreateDocumentDto } from '../../dto/create-document.dto';
import { SubmitDocumentDto } from '../../dto/submit-document.dto';
import { FindDocumentsDto, PreviewDocumentDto, UpdateDocumentDto } from '../../dto/update-document.dto';
import { DocumentService } from './document.service';

@ApiTags('Documents')
@Controller('documents')
export class DocumentController {
  constructor(private readonly service: DocumentService) {}

  // ----- Create page (prototype: ສ້າງເອກະສານ, step 1 "ຂໍ້ມູນເອກະສານ") -----

  @Get('new')
  @RequirePermissions('docs:create')
  @ApiOperation({
    summary: 'Create page options',
    description:
      'One call for the whole create page: your seats (ຜູ້ສ້າງ), departments, document types with templates (ແບບຟອມ), ' +
      'secrecy classes you may use (ຊັ້ນຄວາມລັບ), folders (ເກັບໃນ Folder) and the seats you can put in the route (ຜູ້ອະນຸມັດ).',
  })
  createOptions(@CurrentUser() actor: AuthUser) {
    return this.service.createOptions(actor);
  }

  @Get('new/preview')
  @RequirePermissions('docs:create')
  @ApiOperation({ summary: 'Peek at the next number (ເລກທີ) and the template filled with your details. Saves nothing.' })
  preview(@Query() q: PreviewDocumentDto, @CurrentUser() actor: AuthUser) {
    return this.service.preview(q, actor);
  }

  @Post()
  @RequirePermissions('docs:create')
  @ApiOperation({
    summary: 'Create a document',
    description: 'Saves a draft with version v0.1 and the planned route. With submit=true it is also sent into approval (ສົ່ງອະນຸມັດ), which issues the number.',
  })
  async create(@Body() dto: CreateDocumentDto, @CurrentUser() actor: AuthUser) {
    const doc = await this.service.create(dto, actor);
    return withMessage(dto.submit ? 'ສົ່ງອະນຸມັດແລ້ວ · Document submitted' : 'ບັນທຶກສະບັບຮ່າງແລ້ວ · Draft saved', doc);
  }

  // ----- My documents (ເອກະສານຂອງຂ້ອຍ) -----

  @Get()
  @RequirePermissions('docs:read')
  @ApiOperation({ summary: 'Documents you created (cancelled ones are hidden unless status=cancelled)' })
  findMine(@Query() q: FindDocumentsDto, @CurrentUser() actor: AuthUser) {
    return this.service.findMine(q, actor);
  }

  @Get(':id')
  @RequirePermissions('docs:read')
  @ApiOperation({ summary: 'One document with its current content, route and version history' })
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() actor: AuthUser) {
    return this.service.findOne(id, actor);
  }

  @Patch(':id')
  @RequirePermissions('docs:update')
  @ApiOperation({ summary: 'Edit a draft (or a returned document). Changed content is saved as a new version (v0.2, v0.3 …)' })
  async update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateDocumentDto, @CurrentUser() actor: AuthUser) {
    return withMessage('ບັນທຶກແລ້ວ · Saved', await this.service.update(id, dto, actor));
  }

  @Post(':id/submit')
  @HttpCode(200)
  @RequirePermissions('docs:create')
  @ApiOperation({ summary: 'Send into approval (ສົ່ງອະນຸມັດ): issues the number and makes the first step current' })
  async submit(@Param('id', ParseIntPipe) id: number, @Body() dto: SubmitDocumentDto, @CurrentUser() actor: AuthUser) {
    return withMessage('ສົ່ງອະນຸມັດແລ້ວ · Document submitted', await this.service.submit(id, dto, actor));
  }

  @Put(':id/shares')
  @RequirePermissions('docs:update')
  @ApiOperation({ summary: 'Set who the document is shared with (ແບ່ງປັນ). Creator only, also after it was submitted.' })
  async setShares(@Param('id', ParseIntPipe) id: number, @Body() dto: SetSharesDto, @CurrentUser() actor: AuthUser) {
    return withMessage('ບັນທຶກການແບ່ງປັນແລ້ວ · Sharing saved', await this.service.setShares(id, dto.shares, actor));
  }

  @Delete(':id')
  @RequirePermissions('docs:update')
  @ApiOperation({ summary: 'Cancel a draft. Documents are never hard-deleted.' })
  async cancel(@Param('id', ParseIntPipe) id: number, @CurrentUser() actor: AuthUser) {
    return withMessage('ຍົກເລີກສະບັບຮ່າງແລ້ວ · Draft cancelled', await this.service.cancel(id, actor));
  }
}
