import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Length, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { RuleStepDto } from './create-approval-rule-step.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateApprovalRuleDto {
  @ApiProperty({ example: 'ງົບປະມານເກີນ 50,000 USD' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name: string;

  @ApiPropertyOptional({ description: 'The form (ແບບຟອມ) this rule is for. Null: any form' })
  @IsOptional()
  @IsInt()
  @Min(1)
  document_type_id?: number | null;

  @ApiPropertyOptional({ description: 'Limits the rule to this unit and the units below it. Null: everywhere' })
  @IsOptional()
  @IsInt()
  @Min(1)
  org_unit_id?: number | null;

  @ApiPropertyOptional({ description: 'Null: no lower limit' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amount_min?: number | null;

  @ApiPropertyOptional({ description: 'Null: no upper limit' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amount_max?: number | null;

  @ApiPropertyOptional({ example: 'USD', description: 'Needed when an amount limit is set' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @Length(3, 3)
  currency?: string | null;

  @ApiPropertyOptional({ type: [Number], description: 'Document levels this rule applies to (0-4). Empty: any' })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(4, { each: true })
  doc_levels?: number[];

  @ApiPropertyOptional({ default: 0, description: 'The matching rule with the highest priority wins' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000)
  priority?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiProperty({ type: [RuleStepDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => RuleStepDto)
  steps: RuleStepDto[];
}
