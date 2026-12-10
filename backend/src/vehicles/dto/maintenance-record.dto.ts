import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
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

export class CreateMaintenanceRecordDto {
  @ApiProperty({ example: '2026-12-10' })
  @Matches(DATE_ONLY)
  @IsDateString()
  date: string;

  @ApiProperty({ example: 'Cambio de aceite', maxLength: 255 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  description: string;

  @ApiProperty({ example: 220000 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(9_999_999_999)
  amount: number;

  @ApiPropertyOptional({ description: 'Ítem del catálogo' })
  @IsUUID()
  @IsOptional()
  itemId?: string | null;

  @ApiPropertyOptional({ example: 12500 })
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  @IsOptional()
  odometer?: number | null;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  notes?: string | null;

  @ApiPropertyOptional({ default: false })
  @IsBoolean()
  @IsOptional()
  updateCatalogPrice?: boolean;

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

export class UpdateMaintenanceRecordDto extends PartialType(
  OmitType(CreateMaintenanceRecordDto, ['updateCatalogPrice'] as const),
) {}
