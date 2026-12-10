export const MONTHS = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

export interface BudgetPeriod {
  month: number;
  year: number;
}

/** Hoy en hora local como `YYYY-MM-DD` (`toISOString()` daría el día en UTC). */
export function todayDateOnly(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function isOutsidePeriod(date: string, { month, year }: BudgetPeriod): boolean {
  const [dateYear, dateMonth] = date.split('-').map(Number);
  return dateYear !== year || dateMonth !== month;
}

/** Fecha precargada de un formulario del presupuesto: hoy si es su mes, si no el día 1. */
export function defaultDateForPeriod(period: BudgetPeriod): string {
  const today = todayDateOnly();
  return isOutsidePeriod(today, period)
    ? `${period.year}-${String(period.month).padStart(2, '0')}-01`
    : today;
}
