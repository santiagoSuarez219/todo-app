// spec-041: utilidades compartidas de las vistas de vehículos.
import { z } from 'zod';
import type { FuelPriceSource, FuelType, GeneratedExpenseType } from '../types';

export const FUEL_LABELS: Record<FuelType, string> = {
  corriente: 'Corriente',
  extra: 'Extra',
  diesel: 'Diésel',
};

export const FUEL_SOURCE_LABELS: Record<FuelPriceSource, string> = {
  manual: 'manual',
  refuel: 'tanqueo',
};

export const GENERATED_TYPE_LABELS: Record<GeneratedExpenseType, string> = {
  basico: 'Básico',
  lujo: 'Lujo',
  trabajo: 'Trabajo',
};

export function formatNumber(value: number, maximumFractionDigits = 2): string {
  return value.toLocaleString('es-CO', { maximumFractionDigits });
}

interface NumberRules {
  optional?: boolean;
  /** Admite 0 (por defecto exige mayor que 0). */
  allowZero?: boolean;
  integer?: boolean;
}

/** Campo numérico de formulario: se valida como texto para que '' no sea 0. */
export function numberText({ optional, allowZero, integer }: NumberRules = {}) {
  return z.string().superRefine((value, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (value.trim() === '') {
      if (!optional) fail('Este campo es requerido');
      return;
    }
    const n = Number(value);
    if (!Number.isFinite(n)) fail('Número no válido');
    else if (allowZero ? n < 0 : n <= 0) fail(allowZero ? 'No puede ser negativo' : 'Debe ser mayor a 0');
    else if (integer && !Number.isInteger(n)) fail('Debe ser un número entero');
  });
}

export const toNumber = (value: string): number | undefined => (value.trim() === '' ? undefined : Number(value));

/** Solo las claves que cambiaron entre dos payloads (para PATCH). */
export function changedFields<T extends object>(next: T, previous: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(next).filter(([key, value]) => value !== previous[key as keyof T]),
  ) as Partial<T>;
}

export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? String(err.message) : fallback;
}

export const inputCls =
  'w-full min-h-11 sm:min-h-0 border border-gray-300 dark:border-gray-600 rounded-md px-3 py-2 text-base sm:text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-200 dark:focus:ring-blue-800 disabled:opacity-50 transition-colors';

export const btnPrimary =
  'min-h-11 sm:min-h-0 px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 dark:bg-blue-600 text-white hover:bg-blue-800 dark:hover:bg-blue-700 disabled:opacity-50 transition-colors';

export const btnSecondary =
  'min-h-11 sm:min-h-0 px-4 py-2 text-sm font-medium rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50 transition-colors';

export const btnLink =
  'min-h-11 sm:min-h-0 px-2 py-1 text-xs font-medium rounded text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 disabled:opacity-50 transition-colors';

export const btnDanger =
  'min-h-11 sm:min-h-0 px-2 py-1 text-xs font-medium rounded text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50 transition-colors';

export const cardCls = 'bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700';
