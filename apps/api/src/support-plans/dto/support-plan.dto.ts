import { IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DECIMAL = /^-?\d{1,15}(\.\d{1,2})?$/;

export class TrainingDto {
  @IsString() @MinLength(3) @MaxLength(150) titre!: string;
  @IsString() @MinLength(3) @MaxLength(500) objectif!: string;
  @IsInt() @Min(1) @Max(500) dureeHeures!: number;
  @IsIn(['PRESENTIEL', 'DISTANCE', 'MIXTE']) format!: string;
}

export class TrainingStateDto {
  @IsBoolean() actif!: boolean;
}

export class OpenPlanDto {
  @IsUUID() financementId!: string;
  @IsUUID() agentId!: string;
  @IsString() @MinLength(3) @MaxLength(500) objectif!: string;
}

export class ClosePlanDto {
  @IsString() @MinLength(3) @MaxLength(1000) bilan!: string;
}

export class StepDto {
  @IsUUID() formationId!: string;
  @IsDateString({ strict: true }) @Matches(DAY) datePrevue!: string;
  @IsString() @MinLength(3) @MaxLength(200) indicateur!: string;
  @Matches(DECIMAL) valeurDepart!: string;
  @Matches(DECIMAL) valeurCible!: string;
}

export class AttendanceDto {
  @IsBoolean() present!: boolean;
  @IsDateString({ strict: true }) @Matches(DAY) dateSeance!: string;
  @IsOptional() @IsInt() @Min(1) @Max(500) heures?: number;
}

export class MeasureDto {
  @Matches(DECIMAL) valeur!: string;
  @IsDateString({ strict: true }) @Matches(DAY) dateMesure!: string;
  @IsIn(['DECLARATION', 'DOCUMENT_VU', 'CONSTAT']) preuve!: string;
}
