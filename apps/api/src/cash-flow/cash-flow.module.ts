import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AgentApplicationsModule } from '../agent-applications/agent-applications.module';
import { CashFlowController } from './cash-flow.controller';
import { CashFlowRepository } from './cash-flow.repository';
import { CashFlowService } from './cash-flow.service';
import { createKoraConnector, KORA_CONNECTOR } from './kora-connector';

@Module({
  imports: [AgentApplicationsModule],
  controllers: [CashFlowController],
  providers: [CashFlowRepository, CashFlowService, { provide: KORA_CONNECTOR, inject: [ConfigService], useFactory: createKoraConnector }],
})
export class CashFlowModule {}
