import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsOptional } from 'class-validator';
import { OrgUnitKind } from '../common/enums/user-management.enum';
import { CreateOrgUnitDto } from './create-org-unit.dto';
import { FindAllDto } from './find-all.dto';

export class UpdateOrgUnitDto extends PartialType(CreateOrgUnitDto) {}

const toBool = ({ value }: { value: unknown }) => (value === 'true' || value === true ? true : value === 'false' || value === false ? false : value);

export class FindOrgUnitsDto extends FindAllDto {
  @ApiPropertyOptional({ enum: OrgUnitKind })
  @IsOptional()
  @IsEnum(OrgUnitKind)
  kind?: OrgUnitKind;

  @ApiPropertyOptional({ description: 'Direct children of this unit' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  parent_id?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  is_active?: boolean;
}
