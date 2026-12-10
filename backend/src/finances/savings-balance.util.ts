import { BadRequestException } from '@nestjs/common';

// spec-039 — Funciones puras de ahorros y metas (calendario, redistribución,
// saldos). Sin acceso a DB ni a la fecha del sistema.

export type SavingsMovementKind = 'aporte' | 'retiro';
export type SavingsGoalStatusKind = 'activa' | 'completada' | 'cancelada';

export interface ContributionScheduleEntry {
  installmentNumber: number;
  month: number;
  year: number;
  amount: number;
}

export interface BalanceMovement {
  savingsMovement: SavingsMovementKind;
  amount: number | null;
  plannedAmount: number | null;
}

export interface FundMovement extends BalanceMovement {
  savingsGoalId: string | null;
}

export interface GoalBalances {
  contributedAmount: number;
  withdrawnAmount: number;
  balance: number;
  projectedBalance: number;
  progressPct: number;
  contributionsExecuted: number;
  contributionsTotal: number;
  isFullyFunded: boolean;
}

export interface FundBalances {
  totalBalance: number;
  projectedTotalBalance: number;
  earmarkedBalance: number;
  earmarkedProjectedBalance: number;
  fund: { balance: number; projectedBalance: number };
}

export const round2 = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

const num = (value: number | string | null | undefined): number =>
  value == null ? 0 : Number(value);

/** Reparte `total` en `count` montos de 2 decimales; el último absorbe el redondeo. */
function splitEvenly(total: number, count: number): number[] {
  const base = round2(total / count);
  const amounts: number[] = [];
  let accumulated = 0;
  for (let i = 0; i < count - 1; i++) {
    amounts.push(base);
    accumulated = round2(accumulated + base);
  }
  amounts.push(round2(total - accumulated));
  return amounts;
}

/** Calendario completo de aportes: uno por mes consecutivo, suma exacta = objetivo. */
export function buildContributionSchedule(
  targetAmount: number,
  totalMonths: number,
  startMonth: number,
  startYear: number,
): ContributionScheduleEntry[] {
  const amounts = splitEvenly(targetAmount, totalMonths);
  const startIndex = startYear * 12 + (startMonth - 1);
  return amounts.map((amount, i) => {
    const idx = startIndex + i;
    return {
      installmentNumber: i + 1,
      month: (idx % 12) + 1,
      year: Math.floor(idx / 12),
      amount,
    };
  });
}

/** D9: lo que falta (objetivo − comprometido) repartido entre los meses futuros. */
export function redistributeFutureContributions(
  targetAmount: number,
  committedAmount: number,
  futureCount: number,
): number[] {
  if (futureCount <= 0) {
    throw new BadRequestException(
      'No quedan meses futuros para redistribuir los aportes de la meta',
    );
  }
  return splitEvenly(round2(targetAmount - committedAmount), futureCount);
}

/** Saldos y progreso de una meta a partir de sus movimientos vinculados. */
export function computeGoalBalances(
  targetAmount: number,
  movements: BalanceMovement[],
): GoalBalances {
  let contributed = 0;
  let withdrawn = 0;
  let projected = 0;
  let executedCount = 0;
  let contributionsTotal = 0;

  for (const m of movements) {
    const executed = m.amount != null ? num(m.amount) : null;
    const effective = executed ?? num(m.plannedAmount);
    if (m.savingsMovement === 'aporte') {
      contributionsTotal++;
      if (executed != null) {
        contributed += executed;
        executedCount++;
      }
      projected += effective;
    } else {
      if (executed != null) withdrawn += executed;
      projected -= effective;
    }
  }

  const balance = round2(contributed - withdrawn);
  const target = num(targetAmount);
  return {
    contributedAmount: round2(contributed),
    withdrawnAmount: round2(withdrawn),
    balance,
    projectedBalance: round2(projected),
    progressPct: target > 0 ? round2((balance / target) * 100) : 0,
    contributionsExecuted: executedCount,
    contributionsTotal,
    isFullyFunded: target > 0 && balance >= target,
  };
}

/** Saldos del fondo general. Invariante: total = fund.balance + earmarked. */
export function computeFundBalances(
  initialBalance: number,
  movements: FundMovement[],
  goals: Array<{ id: string; status: SavingsGoalStatusKind }>,
): FundBalances {
  const activeIds = new Set(
    goals.filter((g) => g.status === 'activa').map((g) => g.id),
  );

  let total = num(initialBalance);
  let projectedTotal = num(initialBalance);
  let earmarked = 0;
  let earmarkedProjected = 0;

  for (const m of movements) {
    const sign = m.savingsMovement === 'aporte' ? 1 : -1;
    const executed = m.amount != null ? sign * num(m.amount) : 0;
    const effective =
      sign * (m.amount != null ? num(m.amount) : num(m.plannedAmount));
    total += executed;
    projectedTotal += effective;
    if (m.savingsGoalId && activeIds.has(m.savingsGoalId)) {
      earmarked += executed;
      earmarkedProjected += effective;
    }
  }

  return {
    totalBalance: round2(total),
    projectedTotalBalance: round2(projectedTotal),
    earmarkedBalance: round2(earmarked),
    earmarkedProjectedBalance: round2(earmarkedProjected),
    fund: {
      balance: round2(total - earmarked),
      projectedBalance: round2(projectedTotal - earmarkedProjected),
    },
  };
}
