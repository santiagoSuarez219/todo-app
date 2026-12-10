import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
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

export class CreateRefuelDto {
  @ApiProperty({ example: '2026-12-10' })
  @Matches(DATE_ONLY)
  @IsDateString()
  date: string;

  @ApiProperty({ example: 12500 })
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  odometer: number;

  @ApiProperty({ example: 9.5 })
  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  @Max(9999)
  gallons: number;

  @ApiProperty({ example: 152000 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(1_000_000_000)
  totalAmount: number;

  @ApiPropertyOptional({ description: 'Si falta: totalAmount / gallons' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(10_000_000)
  @IsOptional()
  pricePerGallon?: number;

  @ApiPropertyOptional({ default: true })
  @IsBoolean()
  @IsOptional()
  isFullTank?: boolean;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsString()
  @MaxLength(120)
  @IsOptional()
  station?: string | null;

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

export class UpdateRefuelDto extends PartialType(CreateRefuelDto) {}
