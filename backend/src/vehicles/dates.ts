import { SelectQueryBuilder, ObjectLiteral } from 'typeorm';

/** Fecha de hoy (hora local) como `YYYY-MM-DD`. */
export function today(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Filtra por `year`/`month` de la columna `date` del registro. */
export function filterByRecordDate<T extends ObjectLiteral>(
  qb: SelectQueryBuilder<T>,
  alias: string,
  year?: number,
  month?: number,
): SelectQueryBuilder<T> {
  if (year) qb.andWhere(`EXTRACT(YEAR FROM ${alias}.date) = :year`, { year });
  if (month) {
    qb.andWhere(`EXTRACT(MONTH FROM ${alias}.date) = :month`, { month });
  }
  return qb;
}
