import { OmitType, PartialType } from '@nestjs/swagger';
import { CreateFormDto } from './create-template.dto';

/** Changing body or fields saves a new template version; the old one stays in the history */
export class UpdateFormDto extends PartialType(OmitType(CreateFormDto, ['code'] as const)) {}
