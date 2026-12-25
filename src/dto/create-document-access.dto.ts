import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsEnum, IsInt, Min, ValidateNested } from 'class-validator';
import { SharePermission } from '../models/document-access.entity';

export class ShareDto {
  @ApiProperty({ example: 3 })
  @IsInt()
  @Min(1)
  user_id: number;

  @ApiProperty({ enum: SharePermission, description: 'view = ເບິ່ງຢ່າງດຽວ · comment = ຄຳເຫັນ' })
  @IsEnum(SharePermission)
  permission: SharePermission;
}

export class SetSharesDto {
  @ApiProperty({ type: [ShareDto], description: 'Everyone the document is shared with. People left out lose access.' })
  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique((s: ShareDto) => s.user_id)
  @ValidateNested({ each: true })
  @Type(() => ShareDto)
  shares: ShareDto[];
}
