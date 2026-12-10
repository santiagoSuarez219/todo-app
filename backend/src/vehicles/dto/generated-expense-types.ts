import { ExpenseType } from '../../common/enums/expense-type.enum';

// spec-041: `ahorro` y `pago_deuda` no aplican a gastos generados.
export const GENERATED_EXPENSE_TYPES = [
  ExpenseType.BASICO,
  ExpenseType.LUJO,
  ExpenseType.TRABAJO,
];
