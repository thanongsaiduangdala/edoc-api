import { Module } from '@nestjs/common';
import { ApprovalRuleModule } from '../approval-rule/approval-rule.module';
import { TemplateController } from './template.controller';
import { TemplateService } from './template.service';

@Module({
  imports: [ApprovalRuleModule],
  controllers: [TemplateController],
  providers: [TemplateService],
  exports: [TemplateService],
})
export class TemplateModule {}
