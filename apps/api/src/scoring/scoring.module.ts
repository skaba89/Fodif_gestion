import { Module } from '@nestjs/common';
import { AgentApplicationsModule } from '../agent-applications/agent-applications.module';
import { ScoringController } from './scoring.controller';
import { ScoringRepository } from './scoring.repository';
import { ScoringService } from './scoring.service';

@Module({
  imports: [AgentApplicationsModule],
  controllers: [ScoringController],
  providers: [ScoringRepository, ScoringService],
  exports: [ScoringRepository],
})
export class ScoringModule {}
