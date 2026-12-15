import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { OrgUnitKind } from '../common/enums/user-management.enum';

export class HrmsOrgUnitDto {
  @ApiProperty({ example: 'IT' })
  @IsString()
  @MaxLength(10)
  code: string;

  @ApiPropertyOptional({ example: 'HQ', description: 'Code of the parent unit' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  parent_code?: string | null;

  @ApiProperty({ example: 'ພະແນກໄອທີ' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name_lo: string;

  @ApiPropertyOptional({ example: 'IT Department' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  name_en?: string;

  @ApiProperty({ enum: OrgUnitKind })
  @IsEnum(OrgUnitKind)
  kind: OrgUnitKind;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class HrmsPositionDto {
  @ApiProperty({ example: 'HIT' })
  @IsString()
  @MaxLength(20)
  code: string;

  @ApiProperty({ example: 'IT' })
  @IsString()
  @MaxLength(10)
  org_unit_code: string;

  @ApiProperty({ example: 'Head of IT Department' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title: string;

  @ApiProperty({ example: 2 })
  @IsInt()
  @Min(0)
  @Max(4)
  level: number;

  @ApiPropertyOptional({ example: 'CEO' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  reports_to_code?: string | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  is_c_level?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class HrmsActingDto {
  @ApiProperty({ example: 'HIT' })
  @IsString()
  @MaxLength(20)
  position_code: string;

  @ApiPropertyOptional({ example: '2026-12-15' })
  @IsOptional()
  @IsDateString({ strict: true })
  start_date?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @IsDateString({ strict: true })
  end_date?: string | null;
}

export class HrmsEmployeeDto {
  @ApiProperty({ example: 'EMP-0102', description: 'Employee id in HRMS (the match key)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  employee_code: string;

  @ApiProperty({ example: 'Nok Vongsa' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  full_name: string;

  @ApiPropertyOptional({ example: 'ນ. ນົກ' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  display_name?: string;

  @ApiPropertyOptional({ example: 'nok.v@apb.la' })
  @IsOptional()
  @IsEmail()
  @MaxLength(150)
  email?: string;

  @ApiPropertyOptional({ example: '+856 20 5551 0102' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @ApiPropertyOptional({ default: true, description: 'false = the employee has left; the account is deactivated' })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({ example: 'ITO', description: 'Main position. A change is a transfer: the old seat is ended.' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  position_code?: string | null;

  @ApiPropertyOptional({ example: '2026-12-15', description: 'First day in position_code. Default today.' })
  @IsOptional()
  @IsDateString({ strict: true })
  position_start_date?: string;

  @ApiPropertyOptional({ type: [HrmsActingDto], description: 'Acting appointments (ຮັກສາການ) held now' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => HrmsActingDto)
  acting?: HrmsActingDto[];
}

export class HrmsSyncDto {
  @ApiPropertyOptional({ type: [HrmsOrgUnitDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5000)
  @ValidateNested({ each: true })
  @Type(() => HrmsOrgUnitDto)
  org_units?: HrmsOrgUnitDto[];

  @ApiPropertyOptional({ type: [HrmsPositionDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20000)
  @ValidateNested({ each: true })
  @Type(() => HrmsPositionDto)
  positions?: HrmsPositionDto[];

  @ApiProperty({ type: [HrmsEmployeeDto] })
  @IsArray()
  @ArrayMaxSize(50000)
  @ValidateNested({ each: true })
  @Type(() => HrmsEmployeeDto)
  employees: HrmsEmployeeDto[];

  @ApiPropertyOptional({
    default: false,
    description: 'Deactivate HRMS users that are not in this list (only for a full export)',
  })
  @IsOptional()
  @IsBoolean()
  deactivate_missing?: boolean;

  @ApiPropertyOptional({ default: false, description: 'Check everything and report, but save nothing' })
  @IsOptional()
  @IsBoolean()
  dry_run?: boolean;
}
