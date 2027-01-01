import { Type } from 'class-transformer';
import { IsDateString, IsNumber, Max, Min } from 'class-validator';
import { MAX_AMOUNT } from '../../money';

export class PlanDisbursementDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(MAX_AMOUNT)
  montant!: number;

  @IsDateString()
  datePrevue!: string;
}
