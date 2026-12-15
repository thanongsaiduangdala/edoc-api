import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsInt, IsOptional } from 'class-validator';
import { CreateUserPositionDto } from './create-user-position.dto';
import { FindAllDto } from './find-all.dto';

export class UpdateUserPositionDto extends PartialType(OmitType(CreateUserPositionDto, ['user_id', 'position_id'] as const)) {}

export class EndUserPositionDto {
  @ApiPropertyOptional({ example: '2026-12-15', description: 'Last day in the position. Default yesterday.' })
  @IsOptional()
  @IsDateString({ strict: true })
  end_date?: string;
}

const toBool = ({ value }: { value: unknown }) => (value === 'true' || value === true ? true : value === 'false' || value === false ? false : value);

export class FindUserPositionsDto extends FindAllDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  user_id?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  position_id?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  org_unit_id?: number;

  @ApiPropertyOptional({ default: true, description: 'Only rows held today' })
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  current_only?: boolean;
}
