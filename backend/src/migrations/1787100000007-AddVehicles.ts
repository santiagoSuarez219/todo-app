import { MigrationInterface, QueryRunner } from 'typeorm';

// spec-041: solo crea objetos (sin backfill).
export class AddVehicles1787100000007 implements MigrationInterface {
  name = 'AddVehicles1787100000007';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."fuel_type_enum" AS ENUM('corriente', 'extra', 'diesel')`,
    );
    await queryRunner.query(
      `CREATE TABLE "vehicles" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying(100) NOT NULL,
        "plate" character varying(10),
        "fuelType" "public"."fuel_type_enum" NOT NULL,
        "cityKmPerGallon" numeric(6,2) NOT NULL,
        "highwayKmPerGallon" numeric(6,2) NOT NULL,
        "congestionSpeedKmh" numeric(5,1) NOT NULL DEFAULT '15',
        "freeFlowSpeedKmh" numeric(5,1) NOT NULL DEFAULT '60',
        "initialOdometer" integer,
        "debtId" uuid,
        "isActive" boolean NOT NULL DEFAULT true,
        "notes" text,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_vehicles_city_efficiency" CHECK ("cityKmPerGallon" > 0),
        CONSTRAINT "CHK_vehicles_highway_efficiency" CHECK ("highwayKmPerGallon" > 0),
        CONSTRAINT "CHK_vehicles_congestion_speed" CHECK ("congestionSpeedKmh" > 0),
        CONSTRAINT "CHK_vehicles_speed_order" CHECK ("freeFlowSpeedKmh" > "congestionSpeedKmh"),
        CONSTRAINT "CHK_vehicles_initial_odometer" CHECK ("initialOdometer" >= 0),
        CONSTRAINT "PK_18d8646b59304dce4af3a9e35b6" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE TABLE "fuel_prices" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "fuelType" "public"."fuel_type_enum" NOT NULL,
        "pricePerGallon" numeric(10,2) NOT NULL,
        "effectiveDate" date NOT NULL,
        "source" character varying(10) NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_fuel_prices_price" CHECK ("pricePerGallon" > 0),
        CONSTRAINT "CHK_fuel_prices_source" CHECK ("source" IN ('manual', 'refuel')),
        CONSTRAINT "PK_1344bad7904a8d7439e1474798a" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_fuel_prices_fuelType" ON "fuel_prices" ("fuelType")`,
    );
    await queryRunner.query(
      `CREATE TABLE "vehicle_maintenance_items" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "vehicleId" uuid NOT NULL,
        "name" character varying(120) NOT NULL,
        "intervalKm" integer NOT NULL,
        "price" numeric(12,2) NOT NULL,
        "isActive" boolean NOT NULL DEFAULT true,
        "notes" text,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_vehicle_maintenance_items_interval" CHECK ("intervalKm" > 0),
        CONSTRAINT "CHK_vehicle_maintenance_items_price" CHECK ("price" >= 0),
        CONSTRAINT "PK_c91a0bce06474b0f86b23d542af" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE TABLE "vehicle_trips" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "vehicleId" uuid NOT NULL,
        "date" date NOT NULL,
        "description" character varying(255) NOT NULL,
        "origin" character varying(120),
        "destination" character varying(120),
        "distanceKm" numeric(8,2) NOT NULL,
        "durationMinutes" integer,
        "fuelType" "public"."fuel_type_enum" NOT NULL,
        "fuelPricePerGallon" numeric(10,2) NOT NULL,
        "cityKmPerGallon" numeric(6,2) NOT NULL,
        "highwayKmPerGallon" numeric(6,2) NOT NULL,
        "congestionSpeedKmh" numeric(5,1) NOT NULL,
        "freeFlowSpeedKmh" numeric(5,1) NOT NULL,
        "wearCostPerKm" numeric(12,4) NOT NULL,
        "avgSpeedKmh" numeric(10,2),
        "effectiveKmPerGallon" numeric(8,4) NOT NULL,
        "gallonsEstimated" numeric(8,3) NOT NULL,
        "fuelCost" numeric(12,2) NOT NULL,
        "wearCost" numeric(12,2) NOT NULL,
        "estimatedCost" numeric(12,2) NOT NULL,
        "tollsAmount" numeric(12,2),
        "parkingAmount" numeric(12,2),
        "extrasExpenseId" uuid,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_vehicle_trips_distance" CHECK ("distanceKm" > 0),
        CONSTRAINT "CHK_vehicle_trips_duration" CHECK ("durationMinutes" >= 0),
        CONSTRAINT "CHK_vehicle_trips_tolls" CHECK ("tollsAmount" >= 0),
        CONSTRAINT "CHK_vehicle_trips_parking" CHECK ("parkingAmount" >= 0),
        CONSTRAINT "REL_1f0a3ba5beaaf804eb8475bad4" UNIQUE ("extrasExpenseId"),
        CONSTRAINT "PK_8ba237a32f872dc0bd15fb5201d" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_vehicle_trips_vehicleId_date" ON "vehicle_trips" ("vehicleId", "date")`,
    );
    await queryRunner.query(
      `CREATE TABLE "vehicle_refuels" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "vehicleId" uuid NOT NULL,
        "date" date NOT NULL,
        "odometer" integer NOT NULL,
        "gallons" numeric(8,3) NOT NULL,
        "pricePerGallon" numeric(10,2) NOT NULL,
        "totalAmount" numeric(12,2) NOT NULL,
        "isFullTank" boolean NOT NULL DEFAULT true,
        "station" character varying(120),
        "expenseId" uuid,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_vehicle_refuels_odometer" CHECK ("odometer" >= 0),
        CONSTRAINT "CHK_vehicle_refuels_gallons" CHECK ("gallons" > 0),
        CONSTRAINT "CHK_vehicle_refuels_price" CHECK ("pricePerGallon" > 0),
        CONSTRAINT "CHK_vehicle_refuels_total" CHECK ("totalAmount" > 0),
        CONSTRAINT "REL_3fc5694efaf29ac2cc165028d7" UNIQUE ("expenseId"),
        CONSTRAINT "PK_2032b2914e7d59f8a198a39dc78" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_vehicle_refuels_vehicleId_odometer" ON "vehicle_refuels" ("vehicleId", "odometer")`,
    );
    await queryRunner.query(
      `CREATE TABLE "vehicle_maintenance_records" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "vehicleId" uuid NOT NULL,
        "itemId" uuid,
        "date" date NOT NULL,
        "odometer" integer,
        "description" character varying(255) NOT NULL,
        "amount" numeric(12,2) NOT NULL,
        "notes" text,
        "expenseId" uuid,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_vehicle_maintenance_records_odometer" CHECK ("odometer" >= 0),
        CONSTRAINT "CHK_vehicle_maintenance_records_amount" CHECK ("amount" > 0),
        CONSTRAINT "REL_4122dab05afbf120ba39aa8894" UNIQUE ("expenseId"),
        CONSTRAINT "PK_3856a6fda73a517f0bfb80bdacb" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `ALTER TABLE "expenses" ADD "vehicleId" uuid`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_expenses_vehicleId" ON "expenses" ("vehicleId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "vehicles" ADD CONSTRAINT "FK_02929901a62f7e4c3ed15801271" FOREIGN KEY ("debtId") REFERENCES "debts"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "vehicle_maintenance_items" ADD CONSTRAINT "FK_8ce87eb6532dd00da9d61f1e9d3" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "vehicle_trips" ADD CONSTRAINT "FK_a1ef204f494a2a2b28dafe74856" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "vehicle_trips" ADD CONSTRAINT "FK_1f0a3ba5beaaf804eb8475bad4e" FOREIGN KEY ("extrasExpenseId") REFERENCES "expenses"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "vehicle_refuels" ADD CONSTRAINT "FK_71553fc9e475d5844bc5a6fe039" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "vehicle_refuels" ADD CONSTRAINT "FK_3fc5694efaf29ac2cc165028d76" FOREIGN KEY ("expenseId") REFERENCES "expenses"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "vehicle_maintenance_records" ADD CONSTRAINT "FK_42ef4011ed1106cbc963a1c23d8" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "vehicle_maintenance_records" ADD CONSTRAINT "FK_ceaa50571ba5435c8e6a9c5431b" FOREIGN KEY ("itemId") REFERENCES "vehicle_maintenance_items"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "vehicle_maintenance_records" ADD CONSTRAINT "FK_4122dab05afbf120ba39aa88949" FOREIGN KEY ("expenseId") REFERENCES "expenses"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "expenses" ADD CONSTRAINT "FK_3af77b7ad6ceb7ff5d73663076c" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "expenses" DROP CONSTRAINT "FK_3af77b7ad6ceb7ff5d73663076c"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_expenses_vehicleId"`,
    );
    await queryRunner.query(
      `ALTER TABLE "expenses" DROP COLUMN "vehicleId"`,
    );
    await queryRunner.query(
      `DROP TABLE "vehicle_maintenance_records"`,
    );
    await queryRunner.query(
      `DROP TABLE "vehicle_refuels"`,
    );
    await queryRunner.query(
      `DROP TABLE "vehicle_trips"`,
    );
    await queryRunner.query(
      `DROP TABLE "vehicle_maintenance_items"`,
    );
    await queryRunner.query(
      `DROP TABLE "fuel_prices"`,
    );
    await queryRunner.query(
      `DROP TABLE "vehicles"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."fuel_type_enum"`,
    );
  }
}
