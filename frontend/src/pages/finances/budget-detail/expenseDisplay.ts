import type { ExpenseType } from '../../../types';

export const COP = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 });

export const TYPE_LABELS: Record<ExpenseType, string> = {
  basico: 'Básico',
  lujo: 'Lujo',
  ahorro: 'Ahorro',
  pago_deuda: 'Pago deuda',
  trabajo: 'Trabajo',
};

export const TYPE_COLORS: Record<ExpenseType, string> = {
  basico: 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300',
  lujo: 'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300',
  ahorro: 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300',
  pago_deuda: 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300',
  trabajo: 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-300',
};

