import { Module } from '@nestjs/common';
import { BankLinesController } from './bank-lines.controller';
import { BankLinesRepository } from './bank-lines.repository';
import { ProgramProposalsController } from './program-proposals.controller';
import { ProgramProposalsRepository } from './program-proposals.repository';
import { ProgramsController } from './programs.controller';
import { ProgramsRepository } from './programs.repository';

@Module({
  // Specific /references and /proposals routes are registered before the generic /:id route.
  controllers: [ProgramProposalsController, BankLinesController, ProgramsController],
  providers: [ProgramsRepository, ProgramProposalsRepository, BankLinesRepository],
})
export class ProgramsModule {}
