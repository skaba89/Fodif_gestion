import { Module } from '@nestjs/common';
import { FieldVisitsController } from './field-visits.controller';
import { FieldVisitsRepository } from './field-visits.repository';

@Module({ controllers: [FieldVisitsController], providers: [FieldVisitsRepository] })
export class FieldVisitsModule {}
