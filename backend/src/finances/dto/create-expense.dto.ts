import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { ExpenseType } from '../../common/enums/expense-type.enum';
import { SavingsMovement } from '../../common/enums/savings-movement.enum';

// spec-035: amount/date dejan de ser obligatorios — un gasto puede nacer
// solo planeado (plannedAmount, sin amount/date). La validación cruzada
// (al menos uno de los dos; amount y date siempre juntos) se hace en
// ExpensesService, no aquí, porque depende del estado combinado del dto
// (ver "Semántica derivada" en spec-035).
export class CreateExpenseDto {
  @ApiProperty({ example: 'Mercado semanal', maxLength: 255 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  description: string;

  @ApiPropertyOptional({
    example: 150000,
    description: 'Monto real ya ejecutado. Requiere `date` si se envía.',
  })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @IsOptional()
  amount?: number;

  @ApiPropertyOptional({
    example: '2026-06-24',
    description: 'Fecha real de ejecución. Requiere `amount` si se envía.',
  })
  @IsDateString()
  @IsOptional()
  date?: string;

  @ApiPropertyOptional({
    example: '2026-06-05',
    description:
      'Fecha planeada de pago (spec-038). Independiente de `date` (ejecución real).',
  })
  @IsDateString()
  @IsOptional()
  paymentDate?: string;

  @ApiPropertyOptional({
    example: 150000,
    description: 'Monto planeado del presupuesto.',
  })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @IsOptional()
  plannedAmount?: number;

  @ApiProperty({ enum: ExpenseType })
  @IsEnum(ExpenseType)
  type: ExpenseType;

  @ApiPropertyOptional({
    example: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
    description:
      'Presupuesto al que pertenece. Si se omite, se asigna el del mes de `date` (se crea si no existe). Obligatorio si no hay `date`.',
  })
  @IsUUID()
  @IsOptional()
  budgetId?: string;

  @ApiPropertyOptional({ example: 'f47ac10b-58cc-4372-a567-0e02b2c3d479' })
  @IsUUID()
  @IsOptional()
  creditCardId?: string;

  @ApiPropertyOptional({
    enum: SavingsMovement,
    description:
      'Solo para type `ahorro` (spec-039): `aporte` aumenta los ahorros (default), `retiro` sale de ellos y no suma a los totales del mes.',
  })
  @IsEnum(SavingsMovement)
  @IsOptional()
  savingsMovement?: SavingsMovement;

  @ApiPropertyOptional({
    example: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
    description:
      'Meta de ahorro activa a la que se vincula el movimiento (spec-039). Solo para type `ahorro`.',
  })
  @IsUUID()
  @IsOptional()
  savingsGoalId?: string;

  @ApiPropertyOptional({
    example: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
    description:
      'Vehículo al que se atribuye el gasto (spec-041). No aplica a aportes de ahorro.',
  })
  @IsUUID()
  @IsOptional()
  vehicleId?: string;
}
