import { Type } from 'class-transformer';
import { Equals, IsBoolean, IsDateString, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

export const LINKS = ['APPROVISIONNEMENT', 'PRODUCTION', 'TRANSFORMATION', 'LOGISTIQUE', 'DISTRIBUTION', 'SERVICES'] as const;

export class ProfileDto {
  @IsString() @MinLength(3) @MaxLength(150) titre!: string;
  @IsString() @MinLength(10) @MaxLength(1500) description!: string;
  @IsIn(LINKS) maillon!: (typeof LINKS)[number];
  @IsEmail() @MaxLength(255) contactEmail!: string;
  /** Agreement to publish this exact text. */
  @Equals(true) accord!: boolean;
}

export class NeedDto extends ProfileDto {
  @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/) dateLimite!: string;
}

export class SearchDirectoryDto {
  @IsIn(['FICHE', 'BESOIN']) type: 'FICHE' | 'BESOIN' = 'FICHE';
  @IsOptional() @IsIn(LINKS) maillon?: string;
  @IsOptional() @IsUUID() regionId?: string;
  @IsOptional() @IsUUID() secteurId?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(100_000) page: number = 1;
}

export class ReviewPublicationDto {
  @IsInt() @Min(1) version!: number;
  @IsIn(['PUBLIEE', 'REFUSEE']) decision!: 'PUBLIEE' | 'REFUSEE';
  @IsOptional() @IsString() @MaxLength(500) motif?: string;
}

export class RelationDecisionDto {
  @IsBoolean() accepte!: boolean;
}
