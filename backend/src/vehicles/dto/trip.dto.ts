import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ExpenseType } from '../../common/enums/expense-type.enum';
import { DATE_ONLY } from './date-only';
import { GENERATED_EXPENSE_TYPES } from './generated-expense-types';

export class CreateTripDto {
  @ApiProperty({ example: '2026-12-10' })
  @Matches(DATE_ONLY)
  @IsDateString()
  date: string;

  @ApiProperty({ example: 'Casa a oficina', maxLength: 255 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  description: string;

  @ApiProperty({ example: 12.5 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(100000)
  distanceKm: number;

  @ApiPropertyOptional({ example: 35 })
  @IsInt()
  @Min(0)
  @Max(100000)
  @IsOptional()
  durationMinutes?: number | null;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsString()
  @MaxLength(120)
  @IsOptional()
  origin?: string | null;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsString()
  @MaxLength(120)
  @IsOptional()
  destination?: string | null;

  @ApiPropertyOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1_000_000_000)
  @IsOptional()
  tollsAmount?: number | null;

  @ApiPropertyOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1_000_000_000)
  @IsOptional()
  parkingAmount?: number | null;

  @ApiPropertyOptional({
    enum: GENERATED_EXPENSE_TYPES,
    description: 'Tipo del gasto generado (default `basico`).',
  })
  @IsIn(GENERATED_EXPENSE_TYPES)
  @IsOptional()
  expenseType?: ExpenseType;

  @ApiPropertyOptional({ description: 'Tarjeta del gasto generado' })
  @IsUUID()
  @IsOptional()
  creditCardId?: string;
}

export class UpdateTripDto extends PartialType(CreateTripDto) {
  @ApiPropertyOptional({ default: false })
  @IsBoolean()
  @IsOptional()
  recalculateWithCurrentPrices?: boolean;
}
