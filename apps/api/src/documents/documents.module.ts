import { Module } from '@nestjs/common';
import { AgentApplicationsModule } from '../agent-applications/agent-applications.module';
import { ClamAvService } from './clamav.service';
import { DocumentAnalysisRepository } from './document-analysis.repository';
import { DocumentAnalysisService } from './document-analysis.service';
import { DocumentStorageService } from './document-storage.service';
import { DocumentsController } from './documents.controller';
import { DocumentsRepository } from './documents.repository';
import { DocumentsService } from './documents.service';

@Module({
  imports: [AgentApplicationsModule],
  controllers: [DocumentsController],
  providers: [DocumentsRepository, DocumentStorageService, DocumentsService, ClamAvService, DocumentAnalysisRepository, DocumentAnalysisService],
  exports: [DocumentStorageService, ClamAvService],
})
export class DocumentsModule {}
