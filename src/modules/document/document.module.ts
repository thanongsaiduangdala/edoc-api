import { Module } from '@nestjs/common';
import { ApprovalRuleModule } from '../approval-rule/approval-rule.module';
import { DocumentAccessModule } from '../document-access/document-access.module';
import { DocumentTypeModule } from '../document-type/document-type.module';
import { FolderModule } from '../folder/folder.module';
import { DocumentNumberService } from './document-number.service';
import { DocumentController } from './document.controller';
import { DocumentService } from './document.service';

@Module({
  imports: [DocumentTypeModule, FolderModule, ApprovalRuleModule, DocumentAccessModule],
  controllers: [DocumentController],
  providers: [DocumentService, DocumentNumberService],
  exports: [DocumentService, DocumentNumberService],
})
export class DocumentModule {}
