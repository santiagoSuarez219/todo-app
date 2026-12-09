// spec-039 — Funciones puras de ahorros y metas (calendario, redistribución, saldos).
//
// Redactado en modo test-first (@tester), ANTES de la implementación: este
// archivo está en rojo hasta que exista `savings-balance.util.ts`.
//
// Firmas esperadas de `savings-balance.util.ts` (guía para la implementación;
// todas puras, sin acceso a DB ni a la fecha del sistema):
//
//   type SavingsMovementKind = 'aporte' | 'retiro';
//
//   buildContributionSchedule(
//     targetAmount: number,   // > 0
//     totalMonths: number,    // 1..120
//     startMonth: number,     // 1..12
//     startYear: number,
//   ): Array<{ installmentNumber: number; month: number; year: number; amount: number }>
//     - aporte k = round2(target / N); el ÚLTIMO absorbe el redondeo, de modo
//       que la suma es exactamente `targetAmount`.
//     - meses consecutivos desde startMonth/startYear (cruza de año).
//     - installmentNumber va de 1 a N.
//
//   redistributeFutureContributions(
//     targetAmount: number,
//     committedAmount: number, // Σ aportes de meses <= mes actual (ejecutados o planeados)
//     futureCount: number,     // meses futuros restantes
//   ): number[]                // monto de cada aporte futuro, en orden
//     - restante = round2(target - committed); cada aporte = round2(restante / futureCount);
//       el último absorbe el redondeo (la suma de la salida = restante exacto).
//     - futureCount === 0 => lanza BadRequestException (D9).
//
//   computeGoalBalances(
//     targetAmount: number,
//     movements: Array<{
//       savingsMovement: 'aporte' | 'retiro';
//       amount: number | null;        // ejecutado
//       plannedAmount: number | null; // planeado
//     }>,
//   ): {
//     contributedAmount: number;      // Σ aportes ejecutados
//     withdrawnAmount: number;        // Σ retiros ejecutados
//     balance: number;                // contributed - withdrawn
//     projectedBalance: number;       // Σ (amount ?? plannedAmount): aportes - retiros
//     progressPct: number;            // balance / target * 100
//     contributionsExecuted: number;  // aportes con amount != null
//     contributionsTotal: number;     // total de aportes
//     isFullyFunded: boolean;         // balance >= target
//   }
//
//   computeFundBalances(
//     initialBalance: number,
//     movements: Array<{
//       savingsMovement: 'aporte' | 'retiro';
//       amount: number | null;
//       plannedAmount: number | null;
//       savingsGoalId: string | null;
//     }>,                             // TODOS los gastos `ahorro`, con o sin meta
//     goals: Array<{ id: string; status: 'activa' | 'completada' | 'cancelada' }>,
//   ): {
//     totalBalance: number;
//     projectedTotalBalance: number;
//     earmarkedBalance: number;           // Σ balance de metas ACTIVAS
//     earmarkedProjectedBalance: number;
//     fund: { balance: number; projectedBalance: number };
//   }
//     - totalBalance = initial + Σ aportes ejecutados - Σ retiros ejecutados.
//     - fund.balance = totalBalance - earmarkedBalance (invariante).

import { BadRequestException } from '@nestjs/common';
import {
  buildContributionSchedule,
  computeFundBalances,
  computeGoalBalances,
  redistributeFutureContributions,
} from './savings-balance.util';

const sum = (xs: number[]) =>
  Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;

describe('buildContributionSchedule (spec-039, AC-7)', () => {
  it('reparte 1.000.000 en 3 meses con el redondeo en el último aporte', () => {
    const schedule = buildContributionSchedule(1000000, 3, 1, 2050);
    expect(schedule.map((s) => s.amount)).toEqual([
      333333.33, 333333.33, 333333.34,
    ]);
    expect(sum(schedule.map((s) => s.amount))).toBe(1000000);
  });

  it('numera los aportes de 1 a N', () => {
    const schedule = buildContributionSchedule(1200000, 4, 3, 2050);
    expect(schedule.map((s) => s.installmentNumber)).toEqual([1, 2, 3, 4]);
  });

  it('usa meses consecutivos y cruza de año', () => {
    const schedule = buildContributionSchedule(600000, 4, 11, 2050);
    expect(schedule.map((s) => [s.year, s.month])).toEqual([
      [2050, 11],
      [2050, 12],
      [2051, 1],
      [2051, 2],
    ]);
  });

  it('con totalMonths = 1 el único aporte es el objetivo completo', () => {
    const schedule = buildContributionSchedule(750000.5, 1, 6, 2050);
    expect(schedule).toHaveLength(1);
    expect(schedule[0].amount).toBe(750000.5);
  });

  it('la suma es exactamente el objetivo con montos que no dividen exacto', () => {
    for (const [target, months] of [
      [100, 3],
      [1000000, 7],
      [999999.99, 12],
      [10, 120],
    ] as const) {
      const schedule = buildContributionSchedule(target, months, 1, 2050);
      expect(schedule).toHaveLength(months);
      expect(sum(schedule.map((s) => s.amount))).toBe(target);
    }
  });

  it('con división exacta todos los aportes son iguales', () => {
    const schedule = buildContributionSchedule(900000, 3, 5, 2050);
    expect(schedule.map((s) => s.amount)).toEqual([300000, 300000, 300000]);
  });
});

describe('redistributeFutureContributions (spec-039, D9, AC-9)', () => {
  it('reparte lo que falta entre los meses futuros con el redondeo en el último', () => {
    // objetivo 1.500.000, ya comprometido 500.000,01 en meses <= actual, 3 futuros
    const amounts = redistributeFutureContributions(1500000, 500000.01, 3);
    expect(amounts).toEqual([333333.33, 333333.33, 333333.33]);
    expect(sum([500000.01, ...amounts])).toBe(1500000);
  });

  it('el último aporte absorbe el redondeo cuando el reparto no es exacto', () => {
    const amounts = redistributeFutureContributions(1000, 0, 3);
    expect(amounts).toEqual([333.33, 333.33, 333.34]);
  });

  it('con un solo mes futuro, ese aporte es todo lo que falta', () => {
    expect(redistributeFutureContributions(1000000, 400000, 1)).toEqual([
      600000,
    ]);
  });

  it('la suma de lo comprometido y lo redistribuido es siempre el objetivo', () => {
    const committed = 123456.78;
    const amounts = redistributeFutureContributions(2000000, committed, 7);
    expect(sum([committed, ...amounts])).toBe(2000000);
  });

  it('lanza BadRequestException si no quedan meses futuros', () => {
    expect(() => redistributeFutureContributions(1000000, 500000, 0)).toThrow(
      BadRequestException,
    );
  });
});

describe('computeGoalBalances (spec-039, AC-8)', () => {
  it('solo cuentan los aportes ejecutados en el saldo; los planeados van al proyectado', () => {
    const result = computeGoalBalances(900000, [
      { savingsMovement: 'aporte', amount: 300000, plannedAmount: 300000 },
      { savingsMovement: 'aporte', amount: null, plannedAmount: 300000 },
      { savingsMovement: 'aporte', amount: null, plannedAmount: 300000 },
    ]);
    expect(result.contributedAmount).toBe(300000);
    expect(result.withdrawnAmount).toBe(0);
    expect(result.balance).toBe(300000);
    expect(result.projectedBalance).toBe(900000);
    expect(result.contributionsExecuted).toBe(1);
    expect(result.contributionsTotal).toBe(3);
    expect(result.isFullyFunded).toBe(false);
  });

  it('un retiro ejecutado resta del saldo', () => {
    const result = computeGoalBalances(900000, [
      { savingsMovement: 'aporte', amount: 500000, plannedAmount: 500000 },
      { savingsMovement: 'retiro', amount: 200000, plannedAmount: null },
    ]);
    expect(result.contributedAmount).toBe(500000);
    expect(result.withdrawnAmount).toBe(200000);
    expect(result.balance).toBe(300000);
  });

  it('un retiro planeado resta solo del proyectado', () => {
    const result = computeGoalBalances(900000, [
      { savingsMovement: 'aporte', amount: 500000, plannedAmount: 500000 },
      { savingsMovement: 'retiro', amount: null, plannedAmount: 100000 },
    ]);
    expect(result.balance).toBe(500000);
    expect(result.projectedBalance).toBe(400000);
  });

  it('el proyectado usa amount ?? plannedAmount (el ejecutado manda sobre el plan)', () => {
    const result = computeGoalBalances(900000, [
      { savingsMovement: 'aporte', amount: 350000, plannedAmount: 300000 },
    ]);
    expect(result.projectedBalance).toBe(350000);
  });

  it('calcula progressPct e isFullyFunded sobre el saldo ejecutado', () => {
    const partial = computeGoalBalances(1000, [
      { savingsMovement: 'aporte', amount: 250, plannedAmount: 250 },
    ]);
    expect(partial.progressPct).toBe(25);
    const full = computeGoalBalances(1000, [
      { savingsMovement: 'aporte', amount: 1000, plannedAmount: 1000 },
    ]);
    expect(full.progressPct).toBe(100);
    expect(full.isFullyFunded).toBe(true);
  });

  it('sin movimientos todo es cero', () => {
    const result = computeGoalBalances(1000, []);
    expect(result).toMatchObject({
      contributedAmount: 0,
      withdrawnAmount: 0,
      balance: 0,
      projectedBalance: 0,
      progressPct: 0,
      contributionsExecuted: 0,
      contributionsTotal: 0,
      isFullyFunded: false,
    });
  });
});

describe('computeFundBalances (spec-039, AC-6, AC-13)', () => {
  const activeGoal = { id: 'g1', status: 'activa' as const };

  it('totalBalance = inicial + aportes ejecutados - retiros ejecutados, con o sin meta', () => {
    const result = computeFundBalances(
      100000,
      [
        {
          savingsMovement: 'aporte',
          amount: 50000,
          plannedAmount: 50000,
          savingsGoalId: null,
        },
        {
          savingsMovement: 'aporte',
          amount: 200000,
          plannedAmount: 200000,
          savingsGoalId: 'g1',
        },
        {
          savingsMovement: 'retiro',
          amount: 30000,
          plannedAmount: null,
          savingsGoalId: null,
        },
      ],
      [activeGoal],
    );
    expect(result.totalBalance).toBe(320000);
    expect(result.earmarkedBalance).toBe(200000);
    expect(result.fund.balance).toBe(120000);
  });

  it('cumple el invariante totalBalance = fund.balance + earmarkedBalance', () => {
    const result = computeFundBalances(
      12345.67,
      [
        {
          savingsMovement: 'aporte',
          amount: 1000.1,
          plannedAmount: 1000.1,
          savingsGoalId: 'g1',
        },
        {
          savingsMovement: 'aporte',
          amount: null,
          plannedAmount: 777.77,
          savingsGoalId: 'g1',
        },
        {
          savingsMovement: 'retiro',
          amount: 500.05,
          plannedAmount: null,
          savingsGoalId: 'g2',
        },
        {
          savingsMovement: 'aporte',
          amount: 42,
          plannedAmount: 42,
          savingsGoalId: null,
        },
      ],
      [activeGoal, { id: 'g2', status: 'completada' }],
    );
    expect(sum([result.fund.balance, result.earmarkedBalance])).toBe(
      result.totalBalance,
    );
    expect(
      sum([result.fund.projectedBalance, result.earmarkedProjectedBalance]),
    ).toBe(result.projectedTotalBalance);
  });

  it('los saldos proyectados incluyen los movimientos planeados', () => {
    const result = computeFundBalances(
      0,
      [
        {
          savingsMovement: 'aporte',
          amount: 100,
          plannedAmount: 100,
          savingsGoalId: 'g1',
        },
        {
          savingsMovement: 'aporte',
          amount: null,
          plannedAmount: 100,
          savingsGoalId: 'g1',
        },
        {
          savingsMovement: 'retiro',
          amount: null,
          plannedAmount: 30,
          savingsGoalId: null,
        },
      ],
      [activeGoal],
    );
    expect(result.totalBalance).toBe(100);
    expect(result.projectedTotalBalance).toBe(170);
    expect(result.earmarkedBalance).toBe(100);
    expect(result.earmarkedProjectedBalance).toBe(200);
    expect(result.fund.projectedBalance).toBe(-30);
  });

  it('meta completada con sobrante: el saldo final pasa al fondo', () => {
    // 1000 aportados, compra real de 900 => sobran 100
    const result = computeFundBalances(
      0,
      [
        {
          savingsMovement: 'aporte',
          amount: 1000,
          plannedAmount: 1000,
          savingsGoalId: 'g1',
        },
        {
          savingsMovement: 'retiro',
          amount: 900,
          plannedAmount: null,
          savingsGoalId: 'g1',
        },
      ],
      [{ id: 'g1', status: 'completada' }],
    );
    expect(result.earmarkedBalance).toBe(0);
    expect(result.fund.balance).toBe(100);
    expect(result.totalBalance).toBe(100);
  });

  it('meta completada con faltante: el fondo absorbe el saldo negativo', () => {
    // 1000 aportados, compra real de 1100 => faltan 100
    const result = computeFundBalances(
      500,
      [
        {
          savingsMovement: 'aporte',
          amount: 1000,
          plannedAmount: 1000,
          savingsGoalId: 'g1',
        },
        {
          savingsMovement: 'retiro',
          amount: 1100,
          plannedAmount: null,
          savingsGoalId: 'g1',
        },
      ],
      [{ id: 'g1', status: 'completada' }],
    );
    expect(result.earmarkedBalance).toBe(0);
    expect(result.fund.balance).toBe(400);
    expect(result.totalBalance).toBe(400);
  });

  it('meta cancelada deja de estar apartada: su saldo ejecutado pasa al fondo sin cambiar el total', () => {
    const movements = [
      {
        savingsMovement: 'aporte' as const,
        amount: 300,
        plannedAmount: 300,
        savingsGoalId: 'g1',
      },
    ];
    const before = computeFundBalances(0, movements, [activeGoal]);
    const after = computeFundBalances(0, movements, [
      { id: 'g1', status: 'cancelada' },
    ]);
    expect(before.earmarkedBalance).toBe(300);
    expect(before.fund.balance).toBe(0);
    expect(after.earmarkedBalance).toBe(0);
    expect(after.fund.balance).toBe(300);
    expect(after.totalBalance).toBe(before.totalBalance);
  });

  it('sin movimientos ni metas el total es el saldo inicial', () => {
    const result = computeFundBalances(250000, [], []);
    expect(result.totalBalance).toBe(250000);
    expect(result.projectedTotalBalance).toBe(250000);
    expect(result.earmarkedBalance).toBe(0);
    expect(result.fund.balance).toBe(250000);
  });
});
