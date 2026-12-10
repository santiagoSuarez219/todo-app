import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPaymentDateToExpenses1787100000003 implements MigrationInterface {
  name = 'AddPaymentDateToExpenses1787100000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // spec-038: fecha planeada de pago. Aditiva y nullable: sin default ni
    // backfill, así que ninguna fila existente cambia.
    await queryRunner.query(`ALTER TABLE "expenses" ADD "paymentDate" date`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "expenses" DROP COLUMN "paymentDate"`);
  }
}
