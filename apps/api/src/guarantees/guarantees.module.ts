import { Module } from '@nestjs/common';
import { GuaranteesController } from './guarantees.controller';
import { GuaranteesRepository } from './guarantees.repository';

@Module({ controllers: [GuaranteesController], providers: [GuaranteesRepository] })
export class GuaranteesModule {}
