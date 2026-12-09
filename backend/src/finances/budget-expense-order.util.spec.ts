// spec-038 — Regla de orden de los gastos de un presupuesto (AC-2).
//
// Redactado en modo test-first, ANTES de la implementación: este archivo
// está en rojo hasta que exista `budget-expense-order.util.ts` con
// `sortBudgetExpenses()`. Ver "Regla de orden" en
// spec/spec-038-navegacion-presupuestos-y-orden-gastos.md:
//   fechaEfectiva = paymentDate ?? date
//   1. Sin fecha efectiva arriba, por createdAt asc.
//   2. Resto por fechaEfectiva asc; empate → planned antes que
//      executed/settled → createdAt asc.

import { sortBudgetExpenses } from './budget-expense-order.util';
import { Expense } from './entities/expense.entity';

type Partial038 = {
  description: string;
  plannedAmount?: number | null;
  amount?: number | null;
  date?: string | null;
  paymentDate?: string | null;
  createdAt: string;
};

function expense(p: Partial038): Expense {
  const plannedAmount = p.plannedAmount ?? null;
  const amount = p.amount ?? null;
  const executionStatus: Expense['executionStatus'] =
    plannedAmount != null && amount == null
      ? 'planned'
      : plannedAmount == null && amount != null
        ? 'executed'
        : 'settled';
  return {
    id: p.description,
    description: p.description,
    plannedAmount,
    amount,
    date: p.date ?? null,
    paymentDate: p.paymentDate ?? null,
    createdAt: new Date(p.createdAt),
    executionStatus,
  } as unknown as Expense;
}

const names = (list: Expense[]) => list.map((e) => e.description);

describe('spec-038 — sortBudgetExpenses', () => {
  it('ordena el ejemplo del spec completo', () => {
    const input = [
      expense({
        description: 'Gimnasio',
        plannedAmount: 150000,
        paymentDate: '2027-01-20',
        createdAt: '2026-12-01T10:00:00',
      }),
      expense({
        description: 'Uber',
        amount: 30000,
        date: '2027-01-10',
        createdAt: '2026-12-01T09:00:00',
      }),
      expense({
        description: 'Regalos',
        plannedAmount: 200000,
        createdAt: '2026-12-01T08:00:00',
      }),
      expense({
        description: 'Internet',
        plannedAmount: 90000,
        paymentDate: '2027-01-10',
        createdAt: '2026-12-01T11:00:00',
      }),
      expense({
        description: 'Arriendo',
        plannedAmount: 2000000,
        amount: 2000000,
        date: '2027-01-06',
        paymentDate: '2027-01-05',
        createdAt: '2026-12-01T12:00:00',
      }),
      expense({
        description: 'Mercado',
        plannedAmount: 600000,
        createdAt: '2026-12-01T07:00:00',
      }),
    ];

    expect(names(sortBudgetExpenses(input))).toEqual([
      'Mercado',
      'Regalos',
      'Arriendo',
      'Internet',
      'Uber',
      'Gimnasio',
    ]);
  });

  it('pone arriba los planeados sin paymentDate, por createdAt asc', () => {
    const input = [
      expense({
        description: 'Ejecutado',
        amount: 1000,
        date: '2027-01-01',
        createdAt: '2026-12-01T00:00:00',
      }),
      expense({
        description: 'Plan B',
        plannedAmount: 1000,
        createdAt: '2026-12-03T00:00:00',
      }),
      expense({
        description: 'Plan A',
        plannedAmount: 1000,
        createdAt: '2026-12-02T00:00:00',
      }),
    ];
    expect(names(sortBudgetExpenses(input))).toEqual([
      'Plan A',
      'Plan B',
      'Ejecutado',
    ]);
  });

  it('ordena por fecha efectiva ascendente', () => {
    const input = [
      expense({
        description: 'Día 25',
        amount: 1,
        date: '2027-01-25',
        createdAt: '2026-12-01T00:00:00',
      }),
      expense({
        description: 'Día 3',
        plannedAmount: 1,
        paymentDate: '2027-01-03',
        createdAt: '2026-12-02T00:00:00',
      }),
      expense({
        description: 'Día 12',
        amount: 1,
        date: '2027-01-12',
        createdAt: '2026-12-03T00:00:00',
      }),
    ];
    expect(names(sortBudgetExpenses(input))).toEqual([
      'Día 3',
      'Día 12',
      'Día 25',
    ]);
  });

  it('D4: un settled se ordena por paymentDate, no por su date real', () => {
    const input = [
      expense({
        description: 'Pagado tarde',
        plannedAmount: 1,
        amount: 1,
        date: '2027-01-28',
        paymentDate: '2027-01-02',
        createdAt: '2026-12-02T00:00:00',
      }),
      expense({
        description: 'Día 10',
        amount: 1,
        date: '2027-01-10',
        createdAt: '2026-12-01T00:00:00',
      }),
    ];
    expect(names(sortBudgetExpenses(input))).toEqual([
      'Pagado tarde',
      'Día 10',
    ]);
  });

  it('en empate de fecha, planned va antes que executed/settled', () => {
    const input = [
      expense({
        description: 'Executed',
        amount: 1,
        date: '2027-01-10',
        createdAt: '2026-12-01T00:00:00',
      }),
      expense({
        description: 'Settled',
        plannedAmount: 1,
        amount: 1,
        date: '2027-01-10',
        createdAt: '2026-12-02T00:00:00',
      }),
      expense({
        description: 'Planned',
        plannedAmount: 1,
        paymentDate: '2027-01-10',
        createdAt: '2026-12-03T00:00:00',
      }),
    ];
    expect(names(sortBudgetExpenses(input))).toEqual([
      'Planned',
      'Executed',
      'Settled',
    ]);
  });

  it('en empate de fecha y estado, desempata por createdAt asc', () => {
    const input = [
      expense({
        description: 'Segundo',
        amount: 1,
        date: '2027-01-10',
        createdAt: '2026-12-05T00:00:00',
      }),
      expense({
        description: 'Primero',
        amount: 1,
        date: '2027-01-10',
        createdAt: '2026-12-04T00:00:00',
      }),
    ];
    expect(names(sortBudgetExpenses(input))).toEqual(['Primero', 'Segundo']);
  });

  it('no muta el arreglo de entrada y tolera lista vacía', () => {
    const input = [
      expense({
        description: 'B',
        amount: 1,
        date: '2027-01-20',
        createdAt: '2026-12-01T00:00:00',
      }),
      expense({
        description: 'A',
        amount: 1,
        date: '2027-01-10',
        createdAt: '2026-12-01T00:00:00',
      }),
    ];
    const snapshot = names(input);
    sortBudgetExpenses(input);
    expect(names(input)).toEqual(snapshot);
    expect(sortBudgetExpenses([])).toEqual([]);
  });
});
