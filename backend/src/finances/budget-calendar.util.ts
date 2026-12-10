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

/**
 * Inserta el presupuesto salvo que el mes ya esté ocupado, sin lanzar ante una
 * creación simultánea. Devuelve `true` solo si lo creó esta llamada.
 */
export async function insertBudgetIfMissing(
  manager: EntityManager,
  name: string,
  month: number,
  year: number,
): Promise<boolean> {
  const rows: unknown[] = await manager.query(
    `INSERT INTO "budgets" ("name", "month", "year") VALUES ($1, $2, $3) ON CONFLICT ("month", "year") DO NOTHING RETURNING "id"`,
    [name, month, year],
  );
  return rows.length > 0;
}

/**
 * Devuelve el presupuesto del mes; si no existe, lo crea vacío con nombre
 * autogenerado. spec-040 (T5): `ON CONFLICT DO NOTHING` y luego lectura, para
 * tolerar creaciones simultáneas sin atrapar el 23505 (en Postgres abortaría
 * la transacción en curso).
 */
export async function findOrCreateBudget(
  manager: EntityManager,
  year: number,
  month: number,
): Promise<Budget> {
  const where = { month, year };
  const existing = await manager.findOne(Budget, { where });
  if (existing) return existing;
  await insertBudgetIfMissing(
    manager,
    autoBudgetName(month, year),
    month,
    year,
  );
  return manager.findOneOrFail(Budget, { where });
}

/** Igual que `findOrCreateBudget`, para el mes de una fecha `'YYYY-MM-DD'`. */
export function findOrCreateBudgetForDate(
  manager: EntityManager,
  date: string,
): Promise<Budget> {
  // Se parte el string: `new Date()` correría el día 1 al mes anterior.
  const [year, month] = date.split('-').map(Number);
  return findOrCreateBudget(manager, year, month);
}
