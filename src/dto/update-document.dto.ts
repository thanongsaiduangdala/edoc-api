import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { DocumentStatus } from '../common/enums/document-status.enum';
import { CreateDocumentDto } from './create-document.dto';
import { FindAllDto } from './find-all.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class UpdateDocumentDto extends PartialType(OmitType(CreateDocumentDto, ['document_type_id', 'position_id', 'submit'] as const)) {
  @ApiPropertyOptional({ example: 'ແກ້ໄຂຕາມຄຳເຫັນ', description: 'Short reason, shown in the version history when the content changes' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  change_note?: string;
}

export class FindDocumentsDto extends FindAllDto {
  @ApiPropertyOptional({ enum: DocumentStatus })
  @IsOptional()
  @IsEnum(DocumentStatus)
  status?: DocumentStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  document_type_id?: number;

  @ApiPropertyOptional({ description: '0 = ທົ່ວໄປ (documents not in a folder)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  folder_id?: number;
}

export class PreviewDocumentDto {
  @ApiPropertyOptional({ example: 2 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  document_type_id: number;

  @ApiPropertyOptional({ description: 'Seat to create as. Default: your primary seat' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  position_id?: number;

  @ApiPropertyOptional({ description: 'Owner unit. Default: the unit of the seat' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  org_unit_id?: number;

  @ApiPropertyOptional({ description: 'Title, merged into {Title}' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  title?: string;
}
