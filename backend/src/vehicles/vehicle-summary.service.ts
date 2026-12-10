import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { Expense } from '../finances/entities/expense.entity';
import { ExpensesService } from '../finances/expenses.service';
import { SavingsMovement } from '../common/enums/savings-movement.enum';
import { Vehicle } from './entities/vehicle.entity';
import { VehicleTrip } from './entities/vehicle-trip.entity';
import { VehicleRefuel } from './entities/vehicle-refuel.entity';
import { VehicleMaintenanceRecord } from './entities/vehicle-maintenance-record.entity';
import { VehiclesService } from './vehicles.service';
import {
  averageEfficiency,
  computeRefuelEfficiency,
} from './refuel-efficiency.util';
import { round } from './trip-cost.util';
import { filterByRecordDate } from './dates';

interface PlannedExecuted {
  plannedTotal: number;
  executedTotal: number;
}

export interface VehicleMonthlySummary {
  vehicle: { id: string; name: string };
  year: number;
  month: number;
  trips: {
    count: number;
    distanceKm: number;
    estimatedFuelCost: number;
    estimatedWearCost: number;
    estimatedCost: number;
  };
  real: {
    refuels: { count: number; gallons: number; total: number };
    maintenance: { count: number; total: number };
    tripExtras: { total: number };
    fixed: PlannedExecuted;
    debtInstallments: PlannedExecuted;
    executedTotal: number;
    plannedPendingTotal: number;
  };
  realVariableCostPerKm: number | null;
  realKmPerGallon: number | null;
  estimatedVsRealVariable: {
    estimated: number;
    real: number;
    difference: number;
  };
}

const sum = <T>(rows: T[], pick: (row: T) => number | null | undefined) =>
  round(
    rows.reduce((total, row) => total + Number(pick(row) ?? 0), 0),
    3,
  );

@Injectable()
export class VehicleSummaryService {
  constructor(
    @InjectRepository(Expense)
    private readonly expensesRepository: Repository<Expense>,
    private readonly expensesService: ExpensesService,
    private readonly vehiclesService: VehiclesService,
  ) {}

  async findAll(year: number, month: number): Promise<VehicleMonthlySummary[]> {
    const vehicles = await this.vehiclesService.findAll();
    return Promise.all(vehicles.map((v) => this.build(v, year, month)));
  }

  async findOne(
    vehicleId: string,
    year: number,
    month: number,
  ): Promise<VehicleMonthlySummary> {
    const vehicle = await this.vehiclesService.getOrThrow(vehicleId);
    return this.build(vehicle, year, month);
  }

  /**
   * Trayectos por su `date`; el dinero por el presupuesto del mes. Cada gasto
   * cae en un solo grupo, así que no hay doble conteo.
   */
  private async build(
    vehicle: Vehicle,
    year: number,
    month: number,
  ): Promise<VehicleMonthlySummary> {
    const { manager } = this.expensesRepository;
    const vehicleId = vehicle.id;

    const tripsQuery = manager
      .createQueryBuilder(VehicleTrip, 'trip')
      .where('trip.vehicleId = :vehicleId', { vehicleId });
    const [trips, allTrips, refuels, records, own, installments] =
      await Promise.all([
        filterByRecordDate(tripsQuery, 'trip', year, month).getMany(),
        manager.findBy(VehicleTrip, { vehicleId }),
        manager.findBy(VehicleRefuel, { vehicleId }),
        manager.findBy(VehicleMaintenanceRecord, { vehicleId }),
        this.monthExpenses(
          year,
          month,
          this.expensesRepository
            .createQueryBuilder('expense')
            .where('expense.vehicleId = :vehicleId', { vehicleId }),
        ),
        vehicle.debtId
          ? this.monthExpenses(
              year,
              month,
              this.expensesRepository
                .createQueryBuilder('expense')
                .where('expense.debtId = :debtId', { debtId: vehicle.debtId }),
            )
          : Promise.resolve<Expense[]>([]),
      ]);

    const monthIds = new Set(own.map((e) => e.id));
    const monthRefuels = refuels.filter(
      (r) => r.expenseId && monthIds.has(r.expenseId),
    );
    const refuelIds = new Set(monthRefuels.map((r) => r.expenseId));
    const recordIds = new Set(
      records.map((r) => r.expenseId).filter((id) => id !== null),
    );
    const extrasIds = new Set(
      allTrips.map((t) => t.extrasExpenseId).filter((id) => id !== null),
    );
    const installmentIds = new Set(installments.map((e) => e.id));

    const refuelExpenses = own.filter((e) => refuelIds.has(e.id));
    const recordExpenses = own.filter((e) => recordIds.has(e.id));
    const extrasExpenses = own.filter((e) => extrasIds.has(e.id));
    const fixed = own.filter(
      (e) =>
        !refuelIds.has(e.id) &&
        !recordIds.has(e.id) &&
        !extrasIds.has(e.id) &&
        !installmentIds.has(e.id) &&
        e.savingsMovement !== SavingsMovement.APORTE,
    );

    const refuelTotal = sum(refuelExpenses, (e) => e.amount);
    const maintenanceTotal = sum(recordExpenses, (e) => e.amount);
    const extrasTotal = sum(extrasExpenses, (e) => e.amount);
    const variable = round(refuelTotal + maintenanceTotal + extrasTotal, 2);
    const plannedExecuted = (rows: Expense[]): PlannedExecuted => ({
      plannedTotal: sum(rows, (e) => e.plannedAmount),
      executedTotal: sum(rows, (e) => e.amount),
    });
    const fixedTotals = plannedExecuted(fixed);
    const debtTotals = plannedExecuted(installments);

    const distanceKm = sum(trips, (t) => t.distanceKm);
    const estimatedCost = sum(trips, (t) => t.estimatedCost);
    const { segments } = computeRefuelEfficiency(refuels);
    const closedThisMonth = new Set(monthRefuels.map((r) => r.id));

    return {
      vehicle: { id: vehicle.id, name: vehicle.name },
      year,
      month,
      trips: {
        count: trips.length,
        distanceKm,
        estimatedFuelCost: sum(trips, (t) => t.fuelCost),
        estimatedWearCost: sum(trips, (t) => t.wearCost),
        estimatedCost,
      },
      real: {
        refuels: {
          count: refuelExpenses.length,
          gallons: sum(monthRefuels, (r) => r.gallons),
          total: refuelTotal,
        },
        maintenance: {
          count: recordExpenses.length,
          total: maintenanceTotal,
        },
        tripExtras: { total: extrasTotal },
        fixed: fixedTotals,
        debtInstallments: debtTotals,
        executedTotal: round(
          variable + fixedTotals.executedTotal + debtTotals.executedTotal,
          2,
        ),
        plannedPendingTotal: sum(
          [...fixed, ...installments].filter((e) => e.amount == null),
          (e) => e.plannedAmount,
        ),
      },
      realVariableCostPerKm:
        distanceKm > 0 ? round(variable / distanceKm, 2) : null,
      realKmPerGallon: averageEfficiency(
        segments.filter((s) => closedThisMonth.has(s.toRefuelId)),
      ),
      estimatedVsRealVariable: {
        estimated: estimatedCost,
        real: variable,
        difference: round(variable - estimatedCost, 2),
      },
    };
  }

  private async monthExpenses(
    year: number,
    month: number,
    qb: SelectQueryBuilder<Expense>,
  ): Promise<Expense[]> {
    await this.expensesService.applyMonthScope(qb, year, month);
    return qb.getMany();
  }
}
