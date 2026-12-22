import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { StepMode } from '../common/enums/document-status.enum';
import { TargetKind } from '../models/approval-rule-step.entity';

/** One level of a rule. Its order is its place in the steps array. */
export class RuleStepDto {
  @ApiProperty({ enum: TargetKind, description: 'position: a named seat · unit_head: head of the submitting unit · level_up: next seat above the author · committee: head of a committee unit' })
  @IsEnum(TargetKind)
  target_kind: TargetKind;

  @ApiPropertyOptional({ description: 'Needed when target_kind is position' })
  @IsOptional()
  @IsInt()
  @Min(1)
  target_position_id?: number | null;

  @ApiPropertyOptional({ description: 'Needed when target_kind is committee: the committee unit. Also names the reviewing department of a parallel step' })
  @IsOptional()
  @IsInt()
  @Min(1)
  target_org_unit_id?: number | null;

  @ApiPropertyOptional({ minimum: 0, maximum: 4, description: 'level_up: climb no higher than this level (1 = executive board)' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(4)
  level?: number | null;

  @ApiPropertyOptional({ enum: StepMode, default: StepMode.SEQUENTIAL })
  @IsOptional()
  @IsEnum(StepMode)
  mode?: StepMode;

  @ApiPropertyOptional({ description: 'Steps with the same group run at the same time' })
  @IsOptional()
  @IsInt()
  @Min(1)
  parallel_group?: number | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  is_co_signer?: boolean;

  @ApiPropertyOptional({ description: 'Days this step may take. Null uses the SLA of the form' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  due_days?: number | null;
}
