import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CashFlowController } from './cash-flow.controller';
import { CashFlowRepository } from './cash-flow.repository';
import { CashFlowService } from './cash-flow.service';
import { createKoraConnector, KORA_CONNECTOR } from './kora-connector';

@Module({
  controllers: [CashFlowController],
  providers: [CashFlowRepository, CashFlowService, { provide: KORA_CONNECTOR, inject: [ConfigService], useFactory: createKoraConnector }],
})
export class CashFlowModule {}
