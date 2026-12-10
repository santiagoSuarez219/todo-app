import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * spec-040 (datos): todo gasto queda en un presupuesto y todo mes con ingresos
 * tiene el suyo. Un gasto sin presupuesto va al mes de su `date` o, si no la
 * tiene, al de su `createdAt`.
 */
export class LinkExpensesAndIncomesToBudgets1787100000005 implements MigrationInterface {
  name = 'LinkExpensesAndIncomesToBudgets1787100000005';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const before = await this.counts(queryRunner);
    console.log('[spec-040] antes:', before);

    await queryRunner.query(`
      INSERT INTO "budgets" ("name", "month", "year")
      SELECT
        'Presupuesto ' || (ARRAY['Enero','Febrero','Marzo','Abril','Mayo','Junio',
          'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'])[m."month"]
          || ' ' || m."year",
        m."month",
        m."year"
      FROM (
        SELECT
          EXTRACT(MONTH FROM COALESCE("date", "createdAt"::date))::int AS "month",
          EXTRACT(YEAR FROM COALESCE("date", "createdAt"::date))::int AS "year"
        FROM "expenses"
        WHERE "budgetId" IS NULL
        UNION
        SELECT EXTRACT(MONTH FROM "date")::int, EXTRACT(YEAR FROM "date")::int
        FROM "incomes"
      ) AS m
      ON CONFLICT ("month", "year") DO NOTHING
    `);

    await queryRunner.query(`
      UPDATE "expenses" AS e
      SET "budgetId" = b."id"
      FROM "budgets" AS b
      WHERE e."budgetId" IS NULL
        AND b."month" = EXTRACT(MONTH FROM COALESCE(e."date", e."createdAt"::date))
        AND b."year" = EXTRACT(YEAR FROM COALESCE(e."date", e."createdAt"::date))
    `);

    const after = await this.counts(queryRunner);
    console.log('[spec-040] después:', after);

    if (
      after.orphanExpenses !== '0' ||
      after.expensesTotal !== before.expensesTotal ||
      after.incomesTotal !== before.incomesTotal
    ) {
      throw new Error(
        '[spec-040] la vinculación de gastos a presupuestos no cuadra; se revierte la migración',
      );
    }
  }

  // Sin reversa a propósito: un gasto vinculado y un presupuesto vacío son
  // estados válidos en el esquema anterior, y no se puede distinguir cuáles
  // vínculos creó esta migración.
  public async down(): Promise<void> {}

  private async counts(queryRunner: QueryRunner): Promise<{
    budgets: string;
    orphanExpenses: string;
    expensesTotal: string;
    incomesTotal: string;
  }> {
    const [row] = (await queryRunner.query(`
      SELECT
        (SELECT COUNT(*) FROM "budgets") AS "budgets",
        (SELECT COUNT(*) FROM "expenses" WHERE "budgetId" IS NULL) AS "orphanExpenses",
        (SELECT COALESCE(SUM("amount"), 0) FROM "expenses") AS "expensesTotal",
        (SELECT COALESCE(SUM("amount"), 0) FROM "incomes") AS "incomesTotal"
    `)) as {
      budgets: string;
      orphanExpenses: string;
      expensesTotal: string;
      incomesTotal: string;
    }[];
    return row;
  }
}
