import { Expense } from './entities/expense.entity';

// spec-038: orden de los gastos de UN presupuesto.
//   fechaEfectiva = paymentDate ?? date
//   1. Sin fecha efectiva arriba, por createdAt asc.
//   2. Resto por fechaEfectiva asc; empate → planned antes que
//      executed/settled → createdAt asc → id (estabilidad).
// Pura: no muta el arreglo recibido. Espera `executionStatus` ya calculado.
export function sortBudgetExpenses(expenses: Expense[]): Expense[] {
  const effective = (e: Expense): string | null => e.paymentDate ?? e.date;
  // Los gastos de un presupuesto duplicado comparten `createdAt` (now() de la
  // transacción), así que el último desempate es `id`: orden estable.
  const created = (a: Expense, b: Expense): number =>
    new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() ||
    a.id.localeCompare(b.id);

  return [...expenses].sort((a, b) => {
    const da = effective(a);
    const db = effective(b);
    if (da == null && db == null) return created(a, b);
    if (da == null) return -1;
    if (db == null) return 1;
    if (da !== db) return da < db ? -1 : 1;
    const pa = a.executionStatus === 'planned' ? 0 : 1;
    const pb = b.executionStatus === 'planned' ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return created(a, b);
  });
}
