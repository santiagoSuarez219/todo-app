import { Expense } from './entities/expense.entity';

// spec-038: orden de los gastos de UN presupuesto.
//   fechaEfectiva = paymentDate ?? date
//   1. Sin fecha efectiva arriba, por createdAt asc.
//   2. Resto por fechaEfectiva asc; empate → planned antes que
//      executed/settled → createdAt asc.
// Pura: no muta el arreglo recibido. Espera `executionStatus` ya calculado.
export function sortBudgetExpenses(expenses: Expense[]): Expense[] {
  const effective = (e: Expense): string | null => e.paymentDate ?? e.date;
  const created = (e: Expense): number => new Date(e.createdAt).getTime();

  return [...expenses].sort((a, b) => {
    const da = effective(a);
    const db = effective(b);
    if (da == null && db == null) return created(a) - created(b);
    if (da == null) return -1;
    if (db == null) return 1;
    if (da !== db) return da < db ? -1 : 1;
    const pa = a.executionStatus === 'planned' ? 0 : 1;
    const pb = b.executionStatus === 'planned' ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return created(a) - created(b);
  });
}
