import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsDateString, IsEnum, IsInt, IsOptional, Min } from 'class-validator';
import { PositionSource } from '../common/enums/user-management.enum';

export class CreateUserPositionDto {
  @ApiProperty({ example: 102 })
  @IsInt()
  @Min(1)
  user_id: number;

  @ApiProperty({ example: 4 })
  @IsInt()
  @Min(1)
  position_id: number;

  @ApiPropertyOptional({ example: '2026-12-15', description: 'Default today' })
  @IsOptional()
  @IsDateString({ strict: true })
  start_date?: string;

  @ApiPropertyOptional({ nullable: true, type: String, example: null, description: 'Null while still holding the position' })
  @IsOptional()
  @IsDateString({ strict: true })
  end_date?: string | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_primary?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  is_acting?: boolean;

  @ApiPropertyOptional({ enum: PositionSource, default: PositionSource.MANUAL })
  @IsOptional()
  @IsEnum(PositionSource)
  source?: PositionSource;
}
