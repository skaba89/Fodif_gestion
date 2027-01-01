import { Module } from '@nestjs/common';
import { DocumentsModule } from '../documents/documents.module';
import { FieldPhotosService } from './field-photos.service';
import { FieldVisitsController } from './field-visits.controller';
import { FieldVisitsRepository } from './field-visits.repository';

@Module({ imports: [DocumentsModule], controllers: [FieldVisitsController], providers: [FieldVisitsRepository, FieldPhotosService] })
export class FieldVisitsModule {}
