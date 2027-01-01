import { IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class CreateStatementImportDto {
  @IsUUID()
  banqueId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(255)
  nomFichier!: string;

  /** Stays below the 100 KB JSON body limit of the API. */
  @IsString()
  @MinLength(1)
  @MaxLength(80_000)
  contenu!: string;
}

export class RejectStatementImportDto {
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  motif!: string;
}
