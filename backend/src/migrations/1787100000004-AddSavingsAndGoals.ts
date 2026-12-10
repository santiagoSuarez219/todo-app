import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSavingsAndGoals1787100000004 implements MigrationInterface {
  name = 'AddSavingsAndGoals1787100000004';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Movimiento de ahorro (aporte | retiro) en expenses.
    await queryRunner.query(
      `CREATE TYPE "public"."expenses_savingsmovement_enum" AS ENUM('aporte', 'retiro')`,
    );
    await queryRunner.query(
      `ALTER TABLE "expenses" ADD "savingsMovement" "public"."expenses_savingsmovement_enum"`,
    );

    // 2. Backfill (D8): todos los gastos `ahorro` existentes pasan a aporte.
    await queryRunner.query(
      `UPDATE "expenses" SET "savingsMovement" = 'aporte' WHERE "type" = 'ahorro'`,
    );

    // 3. Invariante: solo los gastos `ahorro` tienen movimiento.
    await queryRunner.query(
      `ALTER TABLE "expenses" ADD CONSTRAINT "CHK_expenses_savings_movement" CHECK (("type" = 'ahorro') = ("savingsMovement" IS NOT NULL))`,
    );

    // 4. Metas de ahorro.
    await queryRunner.query(
      `CREATE TYPE "public"."savings_goals_status_enum" AS ENUM('activa', 'completada', 'cancelada')`,
    );
    await queryRunner.query(
      `CREATE TABLE "savings_goals" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying(255) NOT NULL,
        "targetAmount" numeric(12,2) NOT NULL,
        "totalMonths" integer NOT NULL,
        "startMonth" integer NOT NULL,
        "startYear" integer NOT NULL,
        "status" "public"."savings_goals_status_enum" NOT NULL DEFAULT 'activa',
        "notes" text,
        "completedAt" TIMESTAMP WITH TIME ZONE,
        "cancelledAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        "purchaseId" uuid,
        CONSTRAINT "CHK_savings_goals_target" CHECK ("targetAmount" > 0),
        CONSTRAINT "CHK_savings_goals_months" CHECK ("totalMonths" BETWEEN 1 AND 120),
        CONSTRAINT "PK_savings_goals_id" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_goals" ADD CONSTRAINT "FK_savings_goals_purchase" FOREIGN KEY ("purchaseId") REFERENCES "purchases"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_savings_goals_active_purchase" ON "savings_goals" ("purchaseId") WHERE "status" = 'activa' AND "purchaseId" IS NOT NULL`,
    );

    // 5. Vínculo gasto -> meta.
    await queryRunner.query(`ALTER TABLE "expenses" ADD "savingsGoalId" uuid`);
    await queryRunner.query(
      `ALTER TABLE "expenses" ADD CONSTRAINT "FK_expenses_savings_goal" FOREIGN KEY ("savingsGoalId") REFERENCES "savings_goals"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "expenses" ADD CONSTRAINT "CHK_expenses_savings_goal_type" CHECK ("savingsGoalId" IS NULL OR "type" = 'ahorro')`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_expenses_goal_contribution" ON "expenses" ("savingsGoalId", "installmentNumber") WHERE "savingsGoalId" IS NOT NULL AND "installmentNumber" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_expenses_savingsGoalId" ON "expenses" ("savingsGoalId")`,
    );

    // 6. Fondo general (singleton) con su fila semilla.
    await queryRunner.query(
      `CREATE TABLE "savings_fund" (
        "id" smallint NOT NULL,
        "initialBalance" numeric(12,2) NOT NULL DEFAULT '0',
        "initialBalanceDate" date,
        CONSTRAINT "CHK_savings_fund_singleton" CHECK ("id" = 1),
        CONSTRAINT "PK_savings_fund_id" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `INSERT INTO "savings_fund" ("id", "initialBalance") VALUES (1, 0)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "savings_fund"`);

    await queryRunner.query(`DROP INDEX "public"."IDX_expenses_savingsGoalId"`);
    await queryRunner.query(
      `DROP INDEX "public"."UQ_expenses_goal_contribution"`,
    );
    await queryRunner.query(
      `ALTER TABLE "expenses" DROP CONSTRAINT "CHK_expenses_savings_goal_type"`,
    );
    await queryRunner.query(
      `ALTER TABLE "expenses" DROP CONSTRAINT "FK_expenses_savings_goal"`,
    );
    await queryRunner.query(
      `ALTER TABLE "expenses" DROP COLUMN "savingsGoalId"`,
    );

    await queryRunner.query(
      `DROP INDEX "public"."UQ_savings_goals_active_purchase"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_goals" DROP CONSTRAINT "FK_savings_goals_purchase"`,
    );
    await queryRunner.query(`DROP TABLE "savings_goals"`);
    await queryRunner.query(`DROP TYPE "public"."savings_goals_status_enum"`);

    await queryRunner.query(
      `ALTER TABLE "expenses" DROP CONSTRAINT "CHK_expenses_savings_movement"`,
    );
    await queryRunner.query(
      `ALTER TABLE "expenses" DROP COLUMN "savingsMovement"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."expenses_savingsmovement_enum"`,
    );
  }
}
