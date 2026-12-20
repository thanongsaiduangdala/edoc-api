import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/roles.decorator';
import type { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { CreateFolderDto } from '../../dto/create-folder.dto';
import { FolderService } from './folder.service';

@ApiTags('Folders')
@Controller('folders')
export class FolderController {
  constructor(private readonly service: FolderService) {}

  @Get()
  @RequirePermissions('docs:read')
  @ApiOperation({ summary: 'Folders you can file documents in (yours + shared). No folder = ທົ່ວໄປ' })
  findAll(@CurrentUser() actor: AuthUser) {
    return this.service.visibleTo(actor);
  }

  @Post()
  @RequirePermissions('docs:create')
  @ApiOperation({ summary: 'Create a personal folder (ສ້າງແຟ້ມ)' })
  create(@Body() dto: CreateFolderDto, @CurrentUser() actor: AuthUser) {
    return this.service.create(dto, actor);
  }
}
