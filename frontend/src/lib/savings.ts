// spec-039: utilidades compartidas por las vistas y componentes de ahorros.
import type { ExpenseExecutionStatus, SavingsGoalStatus } from '../types';

export const MONTHS = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

export const MONTHS_SHORT = [
  'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
  'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic',
];

// Hasta 2 decimales: los aportes de una meta pueden ser 333.333,33.
const COP = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatMoney(value: number | null | undefined): string {
  return COP.format(Number(value ?? 0));
}

export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const [year, month, day] = dateStr.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function todayIso(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** Mes siguiente al actual: inicio por defecto del calendario de aportes. */
export function nextMonthDefault(): { month: number; year: number } {
  const now = new Date();
  const idx = now.getFullYear() * 12 + now.getMonth() + 1;
  return { year: Math.floor(idx / 12), month: (idx % 12) + 1 };
}

export const GOAL_STATUS_LABELS: Record<SavingsGoalStatus, string> = {
  activa: 'Activa',
  completada: 'Completada',
  cancelada: 'Cancelada',
};

export const GOAL_STATUS_COLORS: Record<SavingsGoalStatus, string> = {
  activa: 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300',
  completada: 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300',
  cancelada: 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300',
};

export const EXECUTION_STATUS_LABELS: Record<ExpenseExecutionStatus, string> = {
  planned: 'Planeado',
  executed: 'Ejecutado',
  settled: 'Ejecutado',
};

/** Un aporte materializado de una meta no permite cambiar tipo/movimiento/meta (T3). */
export function isMaterializedContribution(e: {
  savingsGoal?: { id: string } | null;
  installmentNumber?: number | null;
}): boolean {
  return !!e.savingsGoal && e.installmentNumber != null;
}
