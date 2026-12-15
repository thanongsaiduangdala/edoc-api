import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsInt, IsOptional, Max, Min } from 'class-validator';
import { CreatePositionDto } from './create-position.dto';
import { FindAllDto } from './find-all.dto';

export class UpdatePositionDto extends PartialType(CreatePositionDto) {}

export class SetPositionHolderDto {
  @ApiProperty({ example: 102 })
  @IsInt()
  @Min(1)
  user_id: number;

  @ApiPropertyOptional({ example: '2026-12-15', description: 'First day. Default today.' })
  @IsOptional()
  @IsDateString({ strict: true })
  start_date?: string;

  @ApiPropertyOptional({ default: false, description: 'Acting appointment (ຮັກສາການ). Acting does not end the current holder.' })
  @IsOptional()
  @IsBoolean()
  is_acting?: boolean;

  @ApiPropertyOptional({ default: true, description: "Make this the user's main position" })
  @IsOptional()
  @IsBoolean()
  is_primary?: boolean;

  @ApiPropertyOptional({ nullable: true, type: String, example: null, description: 'Last day, for acting appointments' })
  @IsOptional()
  @IsDateString({ strict: true })
  end_date?: string | null;
}

const toBool = ({ value }: { value: unknown }) => (value === 'true' || value === true ? true : value === 'false' || value === false ? false : value);

export class FindPositionsDto extends FindAllDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  org_unit_id?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 4 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(4)
  level?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  role_id?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({ description: 'true = seats nobody holds today' })
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  vacant?: boolean;
}
