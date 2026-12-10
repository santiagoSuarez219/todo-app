import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsNumber,
  IsOptional,
  IsPositive,
  Matches,
  Max,
} from 'class-validator';
import { DATE_ONLY } from './date-only';

export class UpsertFuelPriceDto {
  @ApiProperty({ example: 16000 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(10_000_000)
  pricePerGallon: number;

  @ApiPropertyOptional({ example: '2026-12-10' })
  @Matches(DATE_ONLY)
  @IsDateString()
  @IsOptional()
  effectiveDate?: string;
}
