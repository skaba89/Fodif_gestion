import { Module } from '@nestjs/common';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsRepository } from './analytics.repository';
import { AnalyticsService } from './analytics.service';
import { IndicatorsController } from './indicators.controller';
import { IndicatorsRepository } from './indicators.repository';
import { MissingDocumentsAlertService } from './missing-documents-alert.service';
import { ScoringQualityController } from './scoring-quality.controller';
import { ScoringQualityRepository } from './scoring-quality.repository';

@Module({
  controllers: [AnalyticsController, IndicatorsController, ScoringQualityController],
  providers: [AnalyticsRepository, AnalyticsService, MissingDocumentsAlertService, IndicatorsRepository, ScoringQualityRepository],
})
export class AnalyticsModule {}
