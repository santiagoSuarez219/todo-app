import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsUUID, ValidateIf } from 'class-validator';
import { CreateExpenseDto } from './create-expense.dto';

// spec-040 (T2): `budgetId: null` pasa la validación del DTO pero el servicio
// lo rechaza con un mensaje propio. Una vez asignado, solo un budgetId explícito
// lo cambia (spec-035, decisión 3: la fecha no re-ancla). El resto de campos hereda de
// CreateExpenseDto vía PartialType; `budgetId` se omite ahí para poder
// redeclararlo con un tipo distinto (string | null).
export class UpdateExpenseDto extends PartialType(
  OmitType(CreateExpenseDto, [
    'budgetId',
    'paymentDate',
    'savingsGoalId',
    'vehicleId',
  ] as const),
) {
  @ApiPropertyOptional({
    example: null,
    nullable: true,
    description:
      'Mueve el gasto a otro presupuesto. `null` se rechaza (400): un gasto no puede quedar sin presupuesto.',
  })
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  @IsOptional()
  budgetId?: string | null;

  @ApiPropertyOptional({
    example: null,
    nullable: true,
    description: 'Fecha planeada de pago (spec-038). `null` la borra.',
  })
  @ValidateIf((_, value) => value !== null)
  @IsDateString()
  @IsOptional()
  paymentDate?: string | null;

  @ApiPropertyOptional({
    example: null,
    nullable: true,
    description:
      'Meta de ahorro (spec-039). `null` desvincula el movimiento de su meta.',
  })
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  @IsOptional()
  savingsGoalId?: string | null;

  @ApiPropertyOptional({
    example: null,
    nullable: true,
    description: 'Vehículo del gasto (spec-041). `null` lo desvincula.',
  })
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  @IsOptional()
  vehicleId?: string | null;
}
