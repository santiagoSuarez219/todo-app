import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsNumber,
  IsOptional,
  Min,
  ValidateIf,
} from 'class-validator';

export class UpdateSavingsFundDto {
  @ApiPropertyOptional({ example: 1250000, minimum: 0 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @IsOptional()
  initialBalance?: number;

  @ApiPropertyOptional({
    example: '2026-12-01',
    nullable: true,
    description: 'Fecha del saldo inicial. `null` la borra.',
  })
  @ValidateIf((_, value) => value !== null)
  @IsDateString()
  @IsOptional()
  initialBalanceDate?: string | null;
}
