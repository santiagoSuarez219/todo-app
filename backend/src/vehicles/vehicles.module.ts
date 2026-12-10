import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FinancesModule } from '../finances/finances.module';
import { Expense } from '../finances/entities/expense.entity';
import { Vehicle } from './entities/vehicle.entity';
import { FuelPrice } from './entities/fuel-price.entity';
import { VehicleMaintenanceItem } from './entities/vehicle-maintenance-item.entity';
import { VehicleTrip } from './entities/vehicle-trip.entity';
import { VehicleRefuel } from './entities/vehicle-refuel.entity';
import { VehicleMaintenanceRecord } from './entities/vehicle-maintenance-record.entity';
import { VehiclesService } from './vehicles.service';
import { FuelPricesService } from './fuel-prices.service';
import { VehicleMaintenanceService } from './vehicle-maintenance.service';
import { VehicleExpensesService } from './vehicle-expenses.service';
import { VehicleTripsService } from './vehicle-trips.service';
import { VehicleRefuelsService } from './vehicle-refuels.service';
import { VehicleMaintenanceRecordsService } from './vehicle-maintenance-records.service';
import { VehicleSummaryService } from './vehicle-summary.service';
import { VehiclesController } from './vehicles.controller';
import { FuelPricesController } from './fuel-prices.controller';
import { MaintenanceItemsController } from './maintenance-items.controller';
import { TripsController } from './trips.controller';
import { RefuelsController } from './refuels.controller';
import { MaintenanceRecordsController } from './maintenance-records.controller';

const services = [
  VehiclesService,
  FuelPricesService,
  VehicleMaintenanceService,
  VehicleTripsService,
  VehicleRefuelsService,
  VehicleMaintenanceRecordsService,
  VehicleSummaryService,
];

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Vehicle,
      FuelPrice,
      VehicleMaintenanceItem,
      VehicleTrip,
      VehicleRefuel,
      VehicleMaintenanceRecord,
      Expense,
    ]),
    FinancesModule,
  ],
  providers: [...services, VehicleExpensesService],
  controllers: [
    VehiclesController,
    FuelPricesController,
    MaintenanceItemsController,
    TripsController,
    RefuelsController,
    MaintenanceRecordsController,
  ],
  exports: services,
})
export class VehiclesModule {}
