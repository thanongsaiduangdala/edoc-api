import { PartialType } from '@nestjs/swagger';
import { CreateApprovalRuleDto } from './create-approval-rule.dto';

/** Sending steps replaces all steps of the rule */
export class UpdateApprovalRuleDto extends PartialType(CreateApprovalRuleDto) {}
