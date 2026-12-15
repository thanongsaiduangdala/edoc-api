import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

const upperCode = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreatePositionDto {
  @ApiProperty({ example: 2, description: 'Org unit the seat belongs to' })
  @IsInt()
  @Min(1)
  org_unit_id: number;

  @ApiProperty({ example: 'HIT', description: 'Unique short code of the seat' })
  @Transform(upperCode)
  @IsString()
  @MaxLength(20)
  @Matches(/^[A-Z0-9][A-Z0-9_-]*$/, { message: 'code may only use A-Z, 0-9, - and _' })
  code: string;

  @ApiProperty({ example: 'Head of IT Department' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title: string;

  @ApiProperty({ example: 2, minimum: 0, maximum: 4, description: '0 admin · 1 executive board · 2 department · 3 unit/section · 4 staff' })
  @IsInt()
  @Min(0)
  @Max(4)
  level: number;

  @ApiPropertyOptional({ nullable: true, type: Number, example: 1, description: 'The seat this seat reports to' })
  @IsOptional()
  @IsInt()
  @Min(1)
  reports_to_position_id?: number | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  is_c_level?: boolean;

  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    description: 'Default role for whoever holds this seat. Leave empty to pick it from the level (0 Admin, 1-2 Approver, 3 Checker, 4 Maker).',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  role_id?: number | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class CreateUnitPositionDto extends OmitType(CreatePositionDto, ['org_unit_id'] as const) {}
