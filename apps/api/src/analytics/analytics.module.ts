import { Module } from '@nestjs/common';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsRepository } from './analytics.repository';
import { AnalyticsService } from './analytics.service';
import { IndicatorsController } from './indicators.controller';
import { IndicatorsRepository } from './indicators.repository';
import { MissingDocumentsAlertService } from './missing-documents-alert.service';

@Module({
  controllers: [AnalyticsController, IndicatorsController],
  providers: [AnalyticsRepository, AnalyticsService, MissingDocumentsAlertService, IndicatorsRepository],
})
export class AnalyticsModule {}
