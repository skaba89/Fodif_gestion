import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { MAX_AMOUNT } from '../../money';

export class CreateBankLineDto {
  @ApiProperty()
  @IsUUID()
  partenaireBancaireId!: string;

  @ApiProperty({ example: 'CONV-2027-001' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  referenceConvention!: string;

  @ApiProperty({ description: 'Where the amount and the convention come from (document, public page).' })
  @IsString()
  @MinLength(2)
  @MaxLength(500)
  sourceReference!: string;

  @ApiProperty({ example: 500000000 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(MAX_AMOUNT)
  montant!: number;

  @ApiProperty({ example: '2027-01-01' })
  @IsDateString({ strict: true })
  effectiveFrom!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsDateString({ strict: true })
  effectiveTo?: string | null;
}
