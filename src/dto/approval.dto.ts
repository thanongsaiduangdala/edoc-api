import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min, ValidateIf } from 'class-validator';
import { DocumentStatus } from '../common/enums/document-status.enum';
import { FindAllDto } from './find-all.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export const DECISIONS = ['approve', 'reject', 'return', 'step_back'] as const;
export type Decision = (typeof DECISIONS)[number];

export class OpenDocumentDto {
  @ApiPropertyOptional({ description: 'ລະຫັດເປີດເອກະສານ, for documents that have one' })
  @IsOptional()
  @IsString()
  @MaxLength(12)
  access_code?: string;
}

export class DecideDto extends OpenDocumentDto {
  @ApiProperty({ enum: DECISIONS, description: 'return = back to the author · step_back = back to the step before' })
  @IsIn(DECISIONS)
  action: Decision;

  @ApiProperty({ description: 'The version you read (current_version.id). Refused if the document changed since.' })
  @IsInt()
  @Min(1)
  version_id: number;

  @ApiPropertyOptional({ description: 'Required unless action is approve' })
  @ValidateIf((o: DecideDto) => o.action !== 'approve' || !!o.comment)
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'ໃສ່ເຫດຜົນ · comment is required' })
  @MaxLength(2000)
  comment?: string;
}

export class ReassignDto {
  @ApiProperty({ description: 'The seat that takes over the current step' })
  @IsInt()
  @Min(1)
  position_id: number;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'ໃສ່ເຫດຜົນ · comment is required' })
  @MaxLength(2000)
  comment: string;
}

export class AskOpinionDto {
  @ApiProperty({ type: [Number] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsInt({ each: true })
  user_ids: number[];

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  question?: string;
}

export class TextDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'ພິມຄຳເຫັນກ່ອນ · text is required' })
  @MaxLength(2000)
  text: string;
}

export class FindVisibleDocumentsDto extends FindAllDto {
  @ApiPropertyOptional({ description: 'Comma-separated statuses' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.split(',').filter(Boolean) : value))
  @IsArray()
  @IsIn(Object.values(DocumentStatus), { each: true })
  status?: DocumentStatus[];

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  document_type_id?: number;
}
