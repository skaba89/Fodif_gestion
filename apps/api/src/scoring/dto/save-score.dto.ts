import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';

export const SCORE_SOURCES = ['PIECE', 'DECLARATION', 'VISITE', 'ENTRETIEN', 'ANALYSE_AGENT'];

export class ScoreAnswerDto {
  @IsString()
  @MaxLength(100)
  code!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100000)
  scoreObtenu!: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  commentaire?: string;

  @IsOptional()
  @IsIn(SCORE_SOURCES)
  provenance?: string;

  @IsOptional()
  @IsBoolean()
  donneeManquante?: boolean;
}

export class SaveScoreDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ScoreAnswerDto)
  criteres!: ScoreAnswerDto[];
}
