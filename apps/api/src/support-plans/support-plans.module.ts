import { Module } from '@nestjs/common';
import { SupportPlansController } from './support-plans.controller';
import { SupportPlansRepository } from './support-plans.repository';

@Module({ controllers: [SupportPlansController], providers: [SupportPlansRepository] })
export class SupportPlansModule {}
