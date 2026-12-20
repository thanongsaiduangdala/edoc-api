import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateFolderDto {
  @ApiProperty({ example: 'ບົດສະເໜີ 2026' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name_lo: string;

  @ApiPropertyOptional({ example: 'Proposals 2026' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(150)
  name_en?: string;

  @ApiPropertyOptional({ nullable: true, type: Number, description: 'Parent folder. Null = top level' })
  @IsOptional()
  @IsInt()
  @Min(1)
  parent_id?: number | null;
}
