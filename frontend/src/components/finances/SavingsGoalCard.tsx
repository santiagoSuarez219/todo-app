import { Link } from 'react-router-dom';
import type { SavingsGoal } from '../../types';
import {
  GOAL_STATUS_COLORS,
  GOAL_STATUS_LABELS,
  MONTHS_SHORT,
  formatMoney,
} from '../../lib/savings';

interface Props {
  goal: SavingsGoal;
}

export function SavingsGoalCard({ goal }: Props) {
  const isActive = goal.status === 'activa';
  const progress = Math.max(0, Math.min(Number(goal.progressPct), 100));

  return (
    <Link
      to={`/finances/savings/goals/${goal.id}`}
      className={`block bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-4 hover:shadow-md hover:border-blue-300 dark:hover:border-blue-600 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-200 dark:focus-visible:ring-blue-800 ${
        isActive ? '' : 'opacity-80'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">{goal.name}</p>
            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${GOAL_STATUS_COLORS[goal.status]}`}>
              {GOAL_STATUS_LABELS[goal.status]}
            </span>
            {goal.purchase && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300">
                Deseo: {goal.purchase.description}
              </span>
            )}
            {goal.isFullyFunded && isActive && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300">
                Objetivo cubierto
              </span>
            )}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
              <span className="tabular-nums">
                <span className="font-medium text-gray-700 dark:text-gray-200">{formatMoney(goal.balance)}</span>
                {' / '}
                {formatMoney(goal.targetAmount)}
              </span>
              <span className="font-medium text-gray-700 dark:text-gray-200 tabular-nums">{Math.round(progress)}%</span>
            </div>
            <div
              className="h-1.5 w-full bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden"
              role="progressbar"
              aria-valuenow={Math.round(progress)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Avance de ${goal.name}`}
            >
              <div
                className={`h-full rounded-full transition-all ${goal.status === 'completada' ? 'bg-green-500' : 'bg-blue-500'}`}
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-xs text-gray-500 dark:text-gray-400">
            <span>
              <span className="font-medium text-gray-700 dark:text-gray-300">Aportes: </span>
              {goal.contributionsExecuted} / {goal.contributionsTotal}
            </span>
            <span>
              <span className="font-medium text-gray-700 dark:text-gray-300">Inicio: </span>
              {MONTHS_SHORT[goal.startMonth - 1]} {goal.startYear} · {goal.totalMonths} mes{goal.totalMonths !== 1 ? 'es' : ''}
            </span>
            {isActive && goal.nextContribution && (
              <span>
                <span className="font-medium text-gray-700 dark:text-gray-300">Próximo aporte: </span>
                {MONTHS_SHORT[goal.nextContribution.month - 1]} {goal.nextContribution.year} · {formatMoney(goal.nextContribution.plannedAmount)}
              </span>
            )}
          </div>
        </div>
        <svg className="w-4 h-4 mt-1 shrink-0 text-gray-400 dark:text-gray-500" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
        </svg>
      </div>
    </Link>
  );
}
