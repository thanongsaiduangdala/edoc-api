import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';
import { OrgUnitKind } from '../common/enums/user-management.enum';

const upperCode = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const CODE = /^[A-Z0-9][A-Z0-9_-]*$/;

export class CreateOrgUnitDto {
  @ApiPropertyOptional({ nullable: true, type: Number, example: 1, description: 'Parent unit. Null only for head office (hq).' })
  @IsOptional()
  @IsInt()
  @Min(1)
  parent_id?: number | null;

  @ApiProperty({ example: 'IT', description: 'Unique. Used in document numbers.' })
  @Transform(upperCode)
  @IsString()
  @MaxLength(10)
  @Matches(CODE, { message: 'code may only use A-Z, 0-9, - and _' })
  code: string;

  @ApiPropertyOptional({ nullable: true, type: String, example: null, description: 'Numbering code when it differs from code' })
  @IsOptional()
  @Transform(upperCode)
  @IsString()
  @MaxLength(10)
  @Matches(CODE, { message: 'numbering_code may only use A-Z, 0-9, - and _' })
  numbering_code?: string | null;

  @ApiProperty({ example: 'ພະແນກໄອທີ' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name_lo: string;

  @ApiPropertyOptional({ example: 'IT Department' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(150)
  name_en?: string | null;

  @ApiProperty({ enum: OrgUnitKind, example: OrgUnitKind.DEPARTMENT })
  @IsEnum(OrgUnitKind)
  kind: OrgUnitKind;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}
