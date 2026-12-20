import { Module } from '@nestjs/common';
import { DocumentTypeModule } from '../document-type/document-type.module';
import { FolderModule } from '../folder/folder.module';
import { DocumentNumberService } from './document-number.service';
import { DocumentController } from './document.controller';
import { DocumentService } from './document.service';

@Module({
  imports: [DocumentTypeModule, FolderModule],
  controllers: [DocumentController],
  providers: [DocumentService, DocumentNumberService],
  exports: [DocumentService, DocumentNumberService],
})
export class DocumentModule {}
