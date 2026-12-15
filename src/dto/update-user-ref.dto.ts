import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Min, ValidateIf } from 'class-validator';
import { AuthSource, UserStatus } from '../common/enums/user-management.enum';
import { PASSWORD_RULE, PASSWORD_RULE_MESSAGE } from '../common/utils/password.util';
import { CreateUserRefDto } from './create-user-ref.dto';
import { FindAllDto } from './find-all.dto';

export class UpdateUserRefDto extends PartialType(
  OmitType(CreateUserRefDto, ['password', 'must_change_password', 'role_id', 'position_id', 'position_start_date'] as const),
) {}

export class SetUserRoleDto {
  @ApiProperty({ nullable: true, type: Number, description: 'Role id, or null to use the role of the position' })
  @ValidateIf((o: SetUserRoleDto) => o.role_id !== null)
  @IsInt()
  @Min(1)
  role_id: number | null;
}

export class ResetPasswordDto {
  @ApiPropertyOptional({ description: `Leave empty to generate a temporary password. ${PASSWORD_RULE_MESSAGE}` })
  @IsOptional()
  @IsString()
  @Matches(PASSWORD_RULE, { message: PASSWORD_RULE_MESSAGE })
  new_password?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  must_change_password?: boolean;
}

const toBool = ({ value }: { value: unknown }) => (value === 'true' || value === true ? true : value === 'false' || value === false ? false : value);

export class FindUsersDto extends FindAllDto {
  @ApiPropertyOptional({ description: 'Users holding a position in this org unit today' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  org_unit_id?: number;

  @ApiPropertyOptional({ description: 'Effective role (own role, else position role)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  role_id?: number;

  @ApiPropertyOptional({ enum: UserStatus })
  @IsOptional()
  @IsIn(Object.values(UserStatus))
  status?: UserStatus;

  @ApiPropertyOptional({ enum: AuthSource })
  @IsOptional()
  @IsIn(Object.values(AuthSource))
  auth_source?: AuthSource;

  @ApiPropertyOptional({ default: false, description: 'Include deleted users' })
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  include_deleted?: boolean;
}
