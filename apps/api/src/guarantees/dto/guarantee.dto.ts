import { Type } from 'class-transformer';
import { IsNumber, IsOptional, IsString, IsUUID, Matches, IsDateString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { MAX_AMOUNT } from '../../money';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class ProposeGuaranteeDto {
  @IsUUID()
  dossierId!: string;

  @IsUUID()
  banqueId!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(MAX_AMOUNT)
  montantPret!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(100)
  quotitePct!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_AMOUNT)
  montantPrime?: number | null;

  /** Convention or decision giving the coverage, the premium and the dates. */
  @IsString()
  @MinLength(2)
  @MaxLength(500)
  sourceReference!: string;

  @Matches(DAY)
  @IsDateString({ strict: true })
  dateEffet!: string;

  @Matches(DAY)
  @IsDateString({ strict: true })
  dateEcheance!: string;
}

export class GuaranteeReasonDto {
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  motif!: string;
}
