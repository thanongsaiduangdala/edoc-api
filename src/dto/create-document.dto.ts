import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { CURRENCIES, DocumentDirection } from '../common/enums/document-status.enum';
import { Secrecy } from '../common/enums/secrecy.enum';
import { ShareDto } from './create-document-access.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const upper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);

/** One step of the route. Several seats in one step sign at the same time (parallel). */
export class RouteStepDto {
  @ApiProperty({ type: [Number], example: [3], description: 'Seats (position ids) that sign this step. More than one = parallel' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  position_ids: number[];
}

export class CreateDocumentDto {
  @ApiProperty({ example: 2, description: 'ແບບຟອມ · document type' })
  @IsInt()
  @Min(1)
  document_type_id: number;

  @ApiPropertyOptional({
    example: 4,
    description: "The seat you create the document as (ຜູ້ສ້າງ). Default: your primary seat. Must be a seat you hold today.",
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  position_id?: number;

  @ApiPropertyOptional({
    example: 2,
    description: 'ພະແນກ · owner unit. Default: the unit of the seat. Only executive-board seats (level ≤ 1) or users without a seat may pick another unit.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  org_unit_id?: number;

  @ApiProperty({ example: 'ບົດສະເໜີຈັດຊື້ຄອມພິວເຕີ', description: 'ຫົວເລື່ອງ' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title: string;

  @ApiPropertyOptional({ enum: Secrecy, description: 'ຊັ້ນຄວາມລັບ. Default: the type’s secrecy. Cannot be lower than the type’s.' })
  @IsOptional()
  @IsEnum(Secrecy)
  secrecy?: Secrecy;

  @ApiPropertyOptional({ example: 'K9x2', description: 'ລະຫັດເປີດເອກະສານ, 4-12 characters. Required for strictly_secret, ignored for other classes.' })
  @IsOptional()
  @IsString()
  @Length(4, 12)
  access_code?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 4, default: 4, description: '0 top secret · 1 management · 2 department · 3 section · 4 general' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(4)
  doc_level?: number;

  @ApiPropertyOptional({ enum: [DocumentDirection.INTERNAL, DocumentDirection.OUTBOUND], default: DocumentDirection.INTERNAL })
  @IsOptional()
  @IsIn([DocumentDirection.INTERNAL, DocumentDirection.OUTBOUND])
  direction?: DocumentDirection;

  @ApiPropertyOptional({ default: false, description: 'ດ່ວນ · urgent documents trigger SMS' })
  @IsOptional()
  @IsBoolean()
  is_urgent?: boolean;

  @ApiPropertyOptional({ nullable: true, type: Number, example: 20000 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amount?: number | null;

  @ApiPropertyOptional({ nullable: true, enum: CURRENCIES, example: 'USD' })
  @IsOptional()
  @Transform(upper)
  @IsIn(CURRENCIES as unknown as string[])
  currency?: string | null;

  @ApiPropertyOptional({ nullable: true, type: Number, description: 'ເກັບໃນ Folder. Null = ທົ່ວໄປ (General)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  folder_id?: number | null;

  @ApiPropertyOptional({ description: 'ເນື້ອໃນ (HTML or plain text). Empty = the template body with merge fields filled in' })
  @IsOptional()
  @IsString()
  @MaxLength(500_000)
  content?: string;

  @ApiPropertyOptional({ type: Object, description: 'Values for the template input fields' })
  @IsOptional()
  @IsObject()
  form_data?: Record<string, unknown>;

  @ApiPropertyOptional({
    type: [RouteStepDto],
    description: 'ຜູ້ອະນຸມັດ / ຜູ້ເຊັນ ຕາມລຳດັບ. Required before submit.',
    example: [{ position_ids: [3] }, { position_ids: [2, 5] }],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => RouteStepDto)
  route?: RouteStepDto[];

  @ApiPropertyOptional({ type: [ShareDto], description: 'ແບ່ງປັນ · people who may open the document besides its route. On update: left out = unchanged' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique((s: ShareDto) => s.user_id)
  @ValidateNested({ each: true })
  @Type(() => ShareDto)
  shares?: ShareDto[];

  @ApiPropertyOptional({ default: false, description: 'true = save and submit in one call (ສົ່ງອະນຸມັດ). false = save as draft.' })
  @IsOptional()
  @IsBoolean()
  submit?: boolean;
}
