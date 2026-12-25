import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/roles.decorator';
import type { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { withMessage } from '../../common/Interceptors/response.interceptor';
import { AskOpinionDto, DecideDto, type Decision, FindVisibleDocumentsDto, OpenDocumentDto, ReassignDto, TextDto } from '../../dto/approval.dto';
import { ApprovalService } from './approval.service';

const DONE: Record<Decision, string> = {
  approve: 'ອະນຸມັດແລ້ວ · Approved',
  reject: 'ປະຕິເສດແລ້ວ · Rejected',
  return: 'ສົ່ງກັບໃຫ້ຜູ້ສ້າງແກ້ໄຂແລ້ວ · Returned to the author',
  step_back: 'ສົ່ງຄືນຂັ້ນກ່ອນແລ້ວ · Sent back one step',
};

@ApiTags('Approvals')
@Controller('approvals')
export class ApprovalController {
  constructor(private readonly service: ApprovalService) {}

  @Get('inbox')
  @RequirePermissions('docs:read')
  @ApiOperation({ summary: 'ກ່ອງເຂົ້າ: waiting for you, opinions asked of you, returned to you, shared with you, your later steps, and what you decided' })
  inbox(@CurrentUser() actor: AuthUser) {
    return this.service.inbox(actor);
  }

  @Get('counts')
  @RequirePermissions('docs:read')
  @ApiOperation({ summary: 'Numbers for the menu badge and the bell' })
  counts(@CurrentUser() actor: AuthUser) {
    return this.service.counts(actor);
  }

  @Get('documents')
  @RequirePermissions('docs:read')
  @ApiOperation({ summary: 'ເອກະສານທັງໝົດ: every document you may open (system:read sees all submitted documents)' })
  findVisible(@Query() q: FindVisibleDocumentsDto, @CurrentUser() actor: AuthUser) {
    return this.service.findVisible(q, actor);
  }

  @Get(':id/people')
  @RequirePermissions('docs:read')
  @ApiOperation({ summary: 'Seats the step can be handed to, and people who can be asked for an opinion' })
  people(@Param('id', ParseIntPipe) id: number, @CurrentUser() actor: AuthUser) {
    return this.service.people(id, actor);
  }

  @Get(':id')
  @RequirePermissions('docs:read')
  @ApiOperation({ summary: 'The approval page of one document. Its text is left out (locked = true) while an access code is needed.' })
  one(@Param('id', ParseIntPipe) id: number, @CurrentUser() actor: AuthUser) {
    return this.service.open(id, actor);
  }

  @Post(':id/open')
  @HttpCode(200)
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @RequirePermissions('docs:read')
  @ApiOperation({ summary: 'The same page, unlocked with the access code (ລະຫັດເປີດເອກະສານ)' })
  open(@Param('id', ParseIntPipe) id: number, @Body() dto: OpenDocumentDto, @CurrentUser() actor: AuthUser) {
    return this.service.open(id, actor, { access_code: dto.access_code ?? '' });
  }

  @Post(':id/decision')
  @HttpCode(200)
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  @RequirePermissions('docs:approve')
  @ApiOperation({ summary: 'Approve, reject, return to the author or send back one step. In a group step one person is enough.' })
  async decide(@Param('id', ParseIntPipe) id: number, @Body() dto: DecideDto, @CurrentUser() actor: AuthUser) {
    return withMessage(DONE[dto.action], await this.service.decide(id, dto, actor));
  }

  @Post(':id/reassign')
  @HttpCode(200)
  @RequirePermissions('docs:read')
  @ApiOperation({ summary: 'Hand the current step to another seat (docs:forward on your turn, or system:update for a stuck step)' })
  async reassign(@Param('id', ParseIntPipe) id: number, @Body() dto: ReassignDto, @CurrentUser() actor: AuthUser) {
    return withMessage('ສົ່ງຕໍ່ແລ້ວ · Handed over', await this.service.reassign(id, dto, actor));
  }

  @Post(':id/opinions')
  @RequirePermissions('docs:approve')
  @ApiOperation({ summary: 'Ask people for an opinion (ຂໍຄວາມເຫັນ). They can then open the document.' })
  async ask(@Param('id', ParseIntPipe) id: number, @Body() dto: AskOpinionDto, @CurrentUser() actor: AuthUser) {
    return withMessage('ຂໍຄວາມເຫັນແລ້ວ · Asked', await this.service.ask(id, dto, actor));
  }

  @Post(':id/opinions/answer')
  @HttpCode(200)
  @RequirePermissions('docs:opinion')
  async answer(@Param('id', ParseIntPipe) id: number, @Body() dto: TextDto, @CurrentUser() actor: AuthUser) {
    return withMessage('ສົ່ງຄວາມເຫັນແລ້ວ · Opinion sent', await this.service.answer(id, dto.text, actor));
  }

  @Post(':id/comments')
  @RequirePermissions('docs:read')
  async comment(@Param('id', ParseIntPipe) id: number, @Body() dto: TextDto, @CurrentUser() actor: AuthUser) {
    return withMessage('ບັນທຶກຄຳເຫັນແລ້ວ · Comment added', await this.service.comment(id, dto.text, actor));
  }
}
