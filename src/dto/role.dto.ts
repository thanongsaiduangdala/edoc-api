import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateRoleDto {
  @ApiProperty({ example: 'ເລຂາພະແນກ' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ example: 'Department secretary' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  description?: string;

  @ApiProperty({
    example: ['docs:create', 'docs:read', 'registry:read'],
    description: 'Permission keys "<module>:<action>" (see GET /permissions)',
  })
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  @Matches(/^[a-z0-9_-]+:[a-z0-9_-]+$/, { each: true, message: 'each permission must look like module:action' })
  permissions: string[];

  @ApiPropertyOptional({ default: 1, minimum: 0, maximum: 3, description: '0 Public · 1 Internal · 2 Confidential · 3 Top secret' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(3)
  clearance?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  mfa_required?: boolean;
}

export class UpdateRoleDto extends PartialType(CreateRoleDto) {}

export class CreatePermissionDto {
  @ApiProperty({ example: 'archive', description: 'Module key, lower case' })
  @IsString()
  @Matches(/^[a-z0-9_-]{1,30}$/)
  module: string;

  @ApiProperty({ example: 'read', description: 'Action key, lower case' })
  @IsString()
  @Matches(/^[a-z0-9_-]{1,30}$/)
  action: string;

  @ApiProperty({ example: 'ຄັງເອກະສານ' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  module_name_lo: string;

  @ApiProperty({ example: 'Archive' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  module_name_en: string;

  @ApiProperty({ example: 'ອ່ານ / ເບິ່ງ' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  action_name_lo: string;

  @ApiProperty({ example: 'Read' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  action_name_en: string;
}
