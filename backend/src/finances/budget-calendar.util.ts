import { EntityManager } from 'typeorm';
import { Budget } from './entities/budget.entity';

// spec-039, T4: extraído de debts.service.ts para compartirlo con las metas
// de ahorro. Mismo comportamiento que tenía como método privado.

const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export function autoBudgetName(month: number, year: number): string {
  return `Presupuesto ${MONTH_NAMES_ES[month - 1]} ${year}`;
}

/** Devuelve el presupuesto del mes; si no existe, lo crea con nombre autogenerado. */
export async function findOrCreateBudget(
  manager: EntityManager,
  year: number,
  month: number,
): Promise<Budget> {
  const existing = await manager.findOne(Budget, { where: { month, year } });
  if (existing) return existing;
  const created = manager.create(Budget, {
    name: autoBudgetName(month, year),
    month,
    year,
  });
  return manager.save(created);
}
