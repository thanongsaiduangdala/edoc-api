import { Module } from '@nestjs/common';
import { ApprovalRuleController } from './approval-rule.controller';
import { ApprovalRuleService } from './approval-rule.service';

@Module({
  controllers: [ApprovalRuleController],
  providers: [ApprovalRuleService],
  exports: [ApprovalRuleService],
})
export class ApprovalRuleModule {}
