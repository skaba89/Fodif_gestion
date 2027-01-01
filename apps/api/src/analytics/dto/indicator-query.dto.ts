import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsUUID, Matches, Max, Min } from 'class-validator';
import { INDICATOR_CODES, IndicatorCode } from '../indicator-contract';

export const AXES = ['REGION', 'SECTEUR', 'PROGRAMME', 'BANQUE', 'PRODUIT'] as const;

export class IndicatorQueryDto {
  @IsOptional() @IsUUID() regionId?: string;
  @IsOptional() @IsUUID() secteurId?: string;
  @IsOptional() @IsUUID() programmeId?: string;
  @IsOptional() @IsUUID() banqueId?: string;
  @IsOptional() @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @IsOptional() @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
  @IsIn(AXES) axe: (typeof AXES)[number] = 'REGION';
}

export class IndicatorDetailQueryDto extends IndicatorQueryDto {
  @IsIn(INDICATOR_CODES) indicateur!: IndicatorCode;
  @Type(() => Number) @IsInt() @Min(1) @Max(100_000) page: number = 1;
}
