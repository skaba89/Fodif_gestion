import { IsDateString, IsOptional, IsUUID } from 'class-validator';

export class CreateFinancingDto {
  @IsDateString()
  dateSignature!: string;

  @IsDateString()
  dateDebut!: string;

  /** Bank that pays out and collects. Without it, no bank movement can ever be matched with this financing. */
  @IsOptional()
  @IsUUID()
  banqueId?: string;
}
