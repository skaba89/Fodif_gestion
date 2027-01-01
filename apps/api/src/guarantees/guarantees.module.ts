import { Module } from '@nestjs/common';
import { GuaranteeClaimsRepository } from './guarantee-claims.repository';
import { GuaranteesController } from './guarantees.controller';
import { GuaranteesRepository } from './guarantees.repository';

@Module({ controllers: [GuaranteesController], providers: [GuaranteesRepository, GuaranteeClaimsRepository] })
export class GuaranteesModule {}
