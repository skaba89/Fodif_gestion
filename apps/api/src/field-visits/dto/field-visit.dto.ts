import { Type } from 'class-transformer';
import { Equals, IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const AMOUNT = /^\d{1,15}(\.\d{1,2})?$/;
export const MAX_PHOTOS = 3;
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
export const PROOFS = ['DECLARATION', 'DOCUMENT_VU', 'CONSTAT'] as const;
export type Proof = (typeof PROOFS)[number];
export const VISIT_STATUSES = ['PLANIFIEE', 'TRANSMISE', 'A_CORRIGER', 'VALIDEE', 'ANNULEE'] as const;

export class ListVisitsDto extends PaginationQueryDto {
  @IsOptional() @IsIn(VISIT_STATUSES) statut?: string;
}

export class PlanVisitDto {
  @IsUUID() financementId!: string;
  @IsUUID() agentId!: string;
  @IsDateString({ strict: true }) @Matches(DAY) datePrevue!: string;
  @IsString() @MinLength(3) @MaxLength(300) objet!: string;
}

export class VisitRevisionDto {
  @IsInt() @Min(0) revision!: number;
}

export class VisitReasonDto extends VisitRevisionDto {
  @IsString() @MinLength(3) @MaxLength(500) motif!: string;
}

/** Amounts stay decimal strings from the form to PostgreSQL. */
export class VisitReportDto extends VisitRevisionDto {
  @IsUUID() cle!: string;
  @IsDateString({ strict: true }) @Matches(DAY) dateVisite!: string;
  @IsDateString({ strict: true }) @Matches(DAY) periode!: string;
  @Equals(true) consentement!: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) nombreEmployes?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) emploisFemmes?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) emploisCrees?: number;
  @IsOptional() @IsIn(PROOFS) preuveEmploi?: Proof;
  @IsOptional() @Matches(AMOUNT) chiffreAffaires?: string;
  @IsOptional() @IsIn(PROOFS) preuveCa?: Proof;
  @IsOptional() @Matches(AMOUNT) productionLocale?: string;
  @IsOptional() @IsIn(PROOFS) preuveProduction?: Proof;
  @IsOptional() @IsString() @MaxLength(2000) commentaire?: string;
  /** How many photos were sent with the same key. */
  @IsOptional() @IsInt() @Min(0) @Max(MAX_PHOTOS) photos?: number;
  @IsOptional() @IsBoolean() accordPhotos?: boolean;
}

export class VisitPhotoDto {
  @IsUUID() cle!: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(MAX_PHOTOS) numero!: number;
}
