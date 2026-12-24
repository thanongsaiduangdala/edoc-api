import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { AmountMode, SignatureMethod } from '../common/enums/document-status.enum';
import { Secrecy } from '../common/enums/secrecy.enum';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class TemplateFieldDto {
  @ApiProperty({ example: 'User_Name' })
  @IsString()
  @Matches(/^[A-Za-z][A-Za-z0-9_]*$/)
  @MaxLength(40)
  key: string;

  @ApiProperty({ example: 'ຜູ້ສ້າງ' })
  @IsString()
  @MaxLength(100)
  label: string;

  @ApiProperty({ enum: ['merge', 'input'], description: 'merge: filled by the system · input: typed by the author' })
  @IsIn(['merge', 'input'])
  kind: 'merge' | 'input';

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  required?: boolean;
}

/** One step of the default chain: the head of the creator's own unit, or one or more named seats (a group: any one approves) */
export class ChainStepDto {
  @ApiPropertyOptional({ enum: [2, 3], description: '2: head of the creator\'s department · 3: head of the creator\'s unit' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(4)
  own_level?: number;

  @ApiPropertyOptional({ type: [Number], description: 'Seats of this step. More than one: a group, any one may approve' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsInt({ each: true })
  @Min(1, { each: true })
  position_ids?: number[];
}

/** Who may use a form when creating a document */
export class FormAccessDto {
  @ApiProperty({ enum: ['all', 'dept', 'self'], description: 'all: everyone · dept: people in the listed units · self: only the person who set it' })
  @IsIn(['all', 'dept', 'self'])
  mode: 'all' | 'dept' | 'self';

  @ApiPropertyOptional({ type: [Number], description: 'dept: the units' })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  org_unit_ids?: number[];
}

/** A form (ແບບຟອມ): a document type, its starting text (template) and its default approval chain */
export class CreateFormDto {
  @ApiPropertyOptional({ example: 'MEMO', description: 'Left out: made by the system (F001, F002...). Fills {type} in number_format. Cannot be changed later' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @Matches(/^[A-Z0-9_-]{2,10}$/, { message: 'code: 2-10 characters, A-Z, 0-9, - or _' })
  code?: string;

  @ApiProperty({ example: 'ບັນທຶກຂໍ້ຄວາມ' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name_lo: string;

  @ApiPropertyOptional({ example: 'Memo' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(150)
  name_en?: string | null;

  @ApiPropertyOptional({ example: 'General' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(50)
  category?: string | null;

  @ApiPropertyOptional({ example: 'APB/{unit}/{type}/{year}/{seq}', description: 'Tokens: {unit} {type} {year} {seq}. Empty uses the default' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  @Matches(/\{seq\}/, { message: 'number_format must contain {seq}' })
  number_format?: string | null;

  @ApiPropertyOptional({ enum: Secrecy, default: Secrecy.INTERNAL })
  @IsOptional()
  @IsEnum(Secrecy)
  secrecy?: Secrecy;

  @ApiPropertyOptional({ enum: SignatureMethod })
  @IsOptional()
  @IsEnum(SignatureMethod)
  signature_method?: SignatureMethod;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  require_mfa?: boolean;

  @ApiPropertyOptional({ description: 'False for letters that are only registered or acknowledged' })
  @IsOptional()
  @IsBoolean()
  requires_approval?: boolean;

  @ApiPropertyOptional({ default: 7 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  sla_days?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  retention_years?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_permanent?: boolean;

  @ApiPropertyOptional({ enum: AmountMode })
  @IsOptional()
  @IsEnum(AmountMode)
  amount_mode?: AmountMode;

  @ApiPropertyOptional({ type: [String], description: 'Names of attachments that must be uploaded' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  required_attachments?: string[] | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({ description: 'Starting text with merge fields such as {User_Name}, {Position}, {Department}, {Current_Date}. Empty: no starting text' })
  @IsOptional()
  @IsString()
  @MaxLength(200_000)
  body?: string;

  @ApiPropertyOptional({ type: [ChainStepDto], description: 'Default approval chain (ສາຍອະນຸມັດເລີ່ມຕົ້ນ). Empty: the creator picks every approver' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ChainStepDto)
  chain?: ChainStepDto[];

  @ApiPropertyOptional({ type: FormAccessDto, description: 'Who may use the form. Default: everyone' })
  @IsOptional()
  @ValidateNested()
  @Type(() => FormAccessDto)
  access?: FormAccessDto;

  @ApiPropertyOptional({ type: [TemplateFieldDto], description: 'Left out: the {Merge_Fields} found in body' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => TemplateFieldDto)
  fields?: TemplateFieldDto[];
}
