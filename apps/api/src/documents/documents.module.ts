import { Module } from '@nestjs/common';
import { ClamAvService } from './clamav.service';
import { DocumentAnalysisRepository } from './document-analysis.repository';
import { DocumentAnalysisService } from './document-analysis.service';
import { DocumentStorageService } from './document-storage.service';
import { DocumentsController } from './documents.controller';
import { DocumentsRepository } from './documents.repository';
import { DocumentsService } from './documents.service';

@Module({
  controllers: [DocumentsController],
  providers: [DocumentsRepository, DocumentStorageService, DocumentsService, ClamAvService, DocumentAnalysisRepository, DocumentAnalysisService],
  exports: [DocumentStorageService],
})
export class DocumentsModule {}
