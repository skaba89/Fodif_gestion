import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { MAX_AMOUNT } from '../../money';

export class CreateRepaymentDto {
  @IsUUID()
  echeanceId!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(MAX_AMOUNT)
  montant!: number;

  @IsDateString()
  datePaiement!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  referencePaiement?: string;

  @IsOptional()
  @IsString()
  @IsIn(['VIREMENT', 'CHEQUE', 'ESPECES', 'MOBILE_MONEY', 'AUTRE'])
  moyenPaiement?: string;
}
