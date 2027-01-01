import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class ReviewFieldDto {
  @IsIn(['CONFIRME', 'CORRIGE', 'REJETE'])
  decision!: 'CONFIRME' | 'CORRIGE' | 'REJETE';

  @IsOptional()
  @IsString()
  @MaxLength(100)
  valeur?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  motif?: string;
}
