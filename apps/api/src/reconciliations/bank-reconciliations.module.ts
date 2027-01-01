import { Module } from '@nestjs/common';
import { IdempotencyService } from '../common/idempotency.service';
import { BankReconciliationsController } from './bank-reconciliations.controller';
import { BankReconciliationsRepository } from './bank-reconciliations.repository';
import { BankReconciliationsService } from './bank-reconciliations.service';
import { StatementImportsController } from './statement-imports.controller';
import { StatementImportsRepository } from './statement-imports.repository';

@Module({
  controllers: [StatementImportsController, BankReconciliationsController],
  providers: [BankReconciliationsRepository, BankReconciliationsService, IdempotencyService, StatementImportsRepository],
})
export class BankReconciliationsModule {}
