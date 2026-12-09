import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTrabajoToExpenseType1787100000002 implements MigrationInterface {
  name = 'AddTrabajoToExpenseType1787100000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // spec-037: `ALTER TYPE ... ADD VALUE` corre en una transacción, pero el
    // valor nuevo no se puede usar dentro de ella; se sigue el patrón de
    // spec-032 (crear el tipo nuevo, migrar la columna, borrar el viejo y
    // renombrar), que además deja el `down` simétrico.
    // Sin backfill: ningún gasto existente cambia de tipo. `expenses.type` no
    // tiene default, así que no hay que soltarlo ni restaurarlo.
    await queryRunner.query(
      `CREATE TYPE "public"."expenses_type_enum_new" AS ENUM('basico', 'lujo', 'ahorro', 'pago_deuda', 'trabajo')`,
    );
    await queryRunner.query(
      `ALTER TABLE "expenses" ALTER COLUMN "type" TYPE "public"."expenses_type_enum_new" USING "type"::text::"public"."expenses_type_enum_new"`,
    );
    await queryRunner.query(`DROP TYPE "public"."expenses_type_enum"`);
    await queryRunner.query(
      `ALTER TYPE "public"."expenses_type_enum_new" RENAME TO "expenses_type_enum"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Atención: reversión con pérdida — los gastos 'trabajo' se convierten a
    // 'basico' antes de achicar el enum (si no, el USING fallaría). El dato
    // "era de trabajo" no se recupera.
    await queryRunner.query(
      `UPDATE "expenses" SET "type" = 'basico' WHERE "type" = 'trabajo'`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."expenses_type_enum_old" AS ENUM('basico', 'lujo', 'ahorro', 'pago_deuda')`,
    );
    await queryRunner.query(
      `ALTER TABLE "expenses" ALTER COLUMN "type" TYPE "public"."expenses_type_enum_old" USING "type"::text::"public"."expenses_type_enum_old"`,
    );
    await queryRunner.query(`DROP TYPE "public"."expenses_type_enum"`);
    await queryRunner.query(
      `ALTER TYPE "public"."expenses_type_enum_old" RENAME TO "expenses_type_enum"`,
    );
  }
}
