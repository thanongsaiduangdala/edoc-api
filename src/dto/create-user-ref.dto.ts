import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { PASSWORD_RULE, PASSWORD_RULE_MESSAGE } from '../common/utils/password.util';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const lower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);

export class CreateUserRefDto {
  @ApiProperty({ example: 'ສົມຊາຍ ວົງພະຈັນ' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  full_name: string;

  @ApiPropertyOptional({ example: 'ທ. ສົມຊາຍ', description: 'Short name for lists' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  display_name?: string;

  @ApiProperty({ example: 'somxay@apb.la', description: 'Sign-in name. Stored lower case.' })
  @Transform(lower)
  @IsEmail()
  @MaxLength(150)
  email: string;

  @ApiPropertyOptional({ example: '+856 20 5551 0101' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(30)
  phone?: string;

  @ApiPropertyOptional({ example: 'EMP-0101', description: 'Employee id in HRMS' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(50)
  employee_code?: string;

  @ApiPropertyOptional({
    example: 'Apb@2026',
    description: `Leave empty to generate a temporary password, which is returned once. ${PASSWORD_RULE_MESSAGE}`,
  })
  @IsOptional()
  @IsString()
  @Matches(PASSWORD_RULE, { message: PASSWORD_RULE_MESSAGE })
  password?: string;

  @ApiPropertyOptional({ default: true, description: 'Ask the user to choose a new password at first sign-in' })
  @IsOptional()
  @IsBoolean()
  must_change_password?: boolean;

  @ApiPropertyOptional({ description: "The user's own role. Leave empty to use the role of their position." })
  @IsOptional()
  @IsInt()
  @Min(1)
  role_id?: number;

  @ApiPropertyOptional({ description: 'Give the user this position (seat) right away' })
  @IsOptional()
  @IsInt()
  @Min(1)
  position_id?: number;

  @ApiPropertyOptional({ example: '2026-12-15', description: 'First day in position_id. Default today.' })
  @IsOptional()
  @IsDateString({ strict: true })
  position_start_date?: string;
}
