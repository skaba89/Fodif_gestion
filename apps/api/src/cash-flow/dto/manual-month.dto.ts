import { IsString, Matches } from 'class-validator';

const AMOUNT = /^-?\d{1,15}(\.\d{1,2})?$/;

export class ManualMonthDto {
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  mois!: string;

  @Matches(AMOUNT)
  soldeDebut!: string;

  @Matches(AMOUNT)
  encaissements!: string;

  @Matches(AMOUNT)
  decaissements!: string;

  @Matches(AMOUNT)
  soldeFin!: string;
}
