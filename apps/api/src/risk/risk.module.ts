import { Module } from '@nestjs/common';
import { RiskController } from './risk.controller';
import { RiskRepository } from './risk.repository';

@Module({ controllers: [RiskController], providers: [RiskRepository] })
export class RiskModule {}
