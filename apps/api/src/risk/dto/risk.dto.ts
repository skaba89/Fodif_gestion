import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class StressQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  emprunteurs: number = 1;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  perte: number = 50;
}

export class ProposeThresholdDto {
  @IsIn(['EMPRUNTEUR', 'BANQUE', 'SECTEUR', 'REGION', 'RETARD_90'])
  indicateur!: 'EMPRUNTEUR' | 'BANQUE' | 'SECTEUR' | 'REGION' | 'RETARD_90';

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(100)
  seuilPct!: number;

  @IsString()
  @MinLength(2)
  @MaxLength(500)
  sourceReference!: string;
}
