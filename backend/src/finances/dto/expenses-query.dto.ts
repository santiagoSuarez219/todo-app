import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { ExpenseType } from '../../common/enums/expense-type.enum';
import { SavingsMovement } from '../../common/enums/savings-movement.enum';

export class ExpensesQueryDto extends PaginationDto {
  // spec-035: el mes/año lo determina ahora el presupuesto del gasto, no
  // solo su `date` — ver ExpensesService.applyMonthScope().
  @ApiPropertyOptional({ example: 2026 })
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  @IsOptional()
  year?: number;

  @ApiPropertyOptional({ example: 6, minimum: 1, maximum: 12 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  @IsOptional()
  month?: number;

  @ApiPropertyOptional({ example: 'f47ac10b-58cc-4372-a567-0e02b2c3d479' })
  @IsUUID()
  @IsOptional()
  creditCardId?: string;

  @ApiPropertyOptional({ example: 'f47ac10b-58cc-4372-a567-0e02b2c3d479' })
  @IsUUID()
  @IsOptional()
  budgetId?: string;

  @ApiPropertyOptional({
    description: 'Filtra solo gastos planeados sin ejecutar (amount IS NULL).',
  })
  // spec-035: `@Type(() => Boolean)` sobre un query string es un bug — en JS
  // `Boolean("false") === true` (cualquier string no vacío es truthy), así
  // que `?planned=false` terminaba filtrando igual que `?planned=true`.
  // `@Transform` compara el string crudo explícitamente.
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  @IsOptional()
  planned?: boolean;

  @ApiPropertyOptional({
    description: 'Filtra solo gastos ejecutados (amount IS NOT NULL).',
  })
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  @IsOptional()
  executed?: boolean;

  @ApiPropertyOptional({ example: 'groceries' })
  @IsString()
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ enum: ExpenseType })
  @IsEnum(ExpenseType)
  @IsOptional()
  type?: ExpenseType;

  @ApiPropertyOptional({ enum: SavingsMovement })
  @IsEnum(SavingsMovement)
  @IsOptional()
  savingsMovement?: SavingsMovement;

  @ApiPropertyOptional({ example: 'f47ac10b-58cc-4372-a567-0e02b2c3d479' })
  @IsUUID()
  @IsOptional()
  savingsGoalId?: string;

  @ApiPropertyOptional({ example: 'f47ac10b-58cc-4372-a567-0e02b2c3d479' })
  @IsUUID()
  @IsOptional()
  vehicleId?: string;
}
