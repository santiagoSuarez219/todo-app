import { MigrationInterface, QueryRunner } from 'typeorm';

/** spec-040: se elimina el dominio de CDTs. La reversa no recupera los datos. */
export class DropCdts1787100000006 implements MigrationInterface {
  name = 'DropCdts1787100000006';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "cdts"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "cdts" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "bank" character varying(255) NOT NULL, "investedAmount" numeric(15,2) NOT NULL, "interestRate" numeric(5,4) NOT NULL, "startDate" date NOT NULL, "endDate" date NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_cdts" PRIMARY KEY ("id"))`,
    );
  }
}
