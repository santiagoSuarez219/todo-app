import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FuelType } from '../common/enums/fuel-type.enum';
import { Vehicle } from './entities/vehicle.entity';
import { VehicleTrip } from './entities/vehicle-trip.entity';
import { CreateTripDto, UpdateTripDto } from './dto/trip.dto';
import { VehicleRecordsQueryDto } from './dto/vehicles-query.dto';
import { VehiclesService } from './vehicles.service';
import { VehicleExpensesService } from './vehicle-expenses.service';
import {
  calculateTripCost,
  MaintenanceCostItem,
  round,
  TripCostInput,
} from './trip-cost.util';
import { definedOnly, rejectNulls } from './reject-nulls';
import { filterByRecordDate } from './dates';

type Conditions = Pick<
  VehicleTrip,
  | 'fuelType'
  | 'fuelPricePerGallon'
  | 'cityKmPerGallon'
  | 'highwayKmPerGallon'
  | 'congestionSpeedKmh'
  | 'freeFlowSpeedKmh'
>;

@Injectable()
export class VehicleTripsService {
  constructor(
    @InjectRepository(VehicleTrip)
    private readonly tripsRepository: Repository<VehicleTrip>,
    private readonly vehiclesService: VehiclesService,
    private readonly vehicleExpenses: VehicleExpensesService,
  ) {}

  async create(vehicleId: string, dto: CreateTripDto): Promise<VehicleTrip> {
    const vehicle = await this.vehiclesService.getActiveOrThrow(vehicleId);
    const { expenseType, creditCardId, ...data } = dto;
    const trip = this.tripsRepository.create({
      ...definedOnly(data),
      vehicleId,
    });
    this.applyCalculation(
      trip,
      await this.currentConditions(vehicle),
      await this.vehiclesService.findMaintenanceItems(vehicleId),
    );

    const id = await this.tripsRepository.manager.transaction(
      async (manager) => {
        const extras = this.extrasTotal(trip);
        trip.extrasExpenseId =
          extras > 0
            ? await this.vehicleExpenses.create(manager, {
                vehicleId,
                date: trip.date,
                amount: extras,
                description: this.extrasDescription(trip),
                expenseType,
                creditCardId,
              })
            : null;
        return (await manager.save(trip)).id;
      },
    );
    return this.findOne(vehicleId, id);
  }

  async findAll(
    vehicleId: string,
    { page = 1, limit = 20, year, month }: VehicleRecordsQueryDto,
  ): Promise<VehicleTrip[]> {
    await this.vehiclesService.getOrThrow(vehicleId);
    const qb = this.tripsRepository
      .createQueryBuilder('trip')
      .where('trip.vehicleId = :vehicleId', { vehicleId })
      .orderBy('trip.date', 'DESC')
      .addOrderBy('trip.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);
    return filterByRecordDate(qb, 'trip', year, month).getMany();
  }

  async findOne(vehicleId: string, tripId: string): Promise<VehicleTrip> {
    const trip = await this.tripsRepository.findOneBy({
      id: tripId,
      vehicleId,
    });
    if (!trip) throw new NotFoundException(`Trip ${tripId} not found`);
    return trip;
  }

  async update(
    vehicleId: string,
    tripId: string,
    dto: UpdateTripDto,
  ): Promise<VehicleTrip> {
    rejectNulls(dto, [
      'durationMinutes',
      'origin',
      'destination',
      'tollsAmount',
      'parkingAmount',
    ]);
    const trip = await this.findOne(vehicleId, tripId);
    const { expenseType, creditCardId, recalculateWithCurrentPrices, ...data } =
      dto;
    const previous = { ...trip };
    Object.assign(trip, definedOnly(data));

    if (recalculateWithCurrentPrices) {
      const vehicle = await this.vehiclesService.getOrThrow(vehicleId);
      this.applyCalculation(
        trip,
        await this.currentConditions(vehicle),
        await this.vehiclesService.findMaintenanceItems(vehicleId),
      );
    } else if (
      trip.distanceKm !== previous.distanceKm ||
      trip.durationMinutes !== previous.durationMinutes
    ) {
      // D7: se recalcula con el snapshot; el desgaste ya viene agregado por km.
      this.applyCalculation(
        trip,
        previous,
        previous.wearCostPerKm > 0
          ? [{ price: previous.wearCostPerKm, intervalKm: 1 }]
          : [],
      );
    }

    await this.tripsRepository.manager.transaction(async (manager) => {
      const extras = this.extrasTotal(trip);
      const extrasSent =
        dto.tollsAmount !== undefined || dto.parkingAmount !== undefined;
      if (extras === 0) {
        await this.vehicleExpenses.remove(manager, trip.extrasExpenseId);
        trip.extrasExpenseId = null;
      } else if (trip.extrasExpenseId) {
        await this.vehicleExpenses.update(manager, trip.extrasExpenseId, {
          ...(extras !== this.extrasTotal(previous) && { amount: extras }),
          ...(trip.date !== previous.date && { date: trip.date }),
          ...(trip.description !== previous.description && {
            description: this.extrasDescription(trip),
          }),
          expenseType,
          creditCardId,
        });
      } else if (extrasSent) {
        trip.extrasExpenseId = await this.vehicleExpenses.create(manager, {
          vehicleId,
          date: trip.date,
          amount: extras,
          description: this.extrasDescription(trip),
          expenseType,
          creditCardId,
        });
      }
      await manager.save(trip);
    });
    return this.findOne(vehicleId, tripId);
  }

  async remove(vehicleId: string, tripId: string): Promise<void> {
    const trip = await this.findOne(vehicleId, tripId);
    await this.tripsRepository.manager.transaction(async (manager) => {
      const { extrasExpenseId } = trip;
      await manager.remove(trip);
      await this.vehicleExpenses.remove(manager, extrasExpenseId);
    });
  }

  private async currentConditions(vehicle: Vehicle): Promise<Conditions> {
    const fuelType: FuelType = vehicle.fuelType;
    const price = await this.vehiclesService.findFuelPrice(fuelType);
    if (!price) {
      throw new BadRequestException(
        `No hay precio registrado para ${fuelType}: regístralo antes de guardar el trayecto.`,
      );
    }
    return {
      fuelType,
      fuelPricePerGallon: price.pricePerGallon,
      cityKmPerGallon: vehicle.cityKmPerGallon,
      highwayKmPerGallon: vehicle.highwayKmPerGallon,
      congestionSpeedKmh: vehicle.congestionSpeedKmh,
      freeFlowSpeedKmh: vehicle.freeFlowSpeedKmh,
    };
  }

  private applyCalculation(
    trip: VehicleTrip,
    conditions: Conditions,
    maintenanceItems: MaintenanceCostItem[],
  ): void {
    const snapshot = {
      fuelType: conditions.fuelType,
      fuelPricePerGallon: conditions.fuelPricePerGallon,
      cityKmPerGallon: conditions.cityKmPerGallon,
      highwayKmPerGallon: conditions.highwayKmPerGallon,
      congestionSpeedKmh: conditions.congestionSpeedKmh,
      freeFlowSpeedKmh: conditions.freeFlowSpeedKmh,
    };
    const input: TripCostInput = {
      ...snapshot,
      distanceKm: trip.distanceKm,
      durationMinutes: trip.durationMinutes,
      maintenanceItems,
    };
    const result = calculateTripCost(input);
    Object.assign(trip, snapshot, {
      wearCostPerKm: result.wearCostPerKm,
      avgSpeedKmh: result.avgSpeedKmh,
      effectiveKmPerGallon: result.effectiveKmPerGallon,
      gallonsEstimated: result.gallons,
      fuelCost: result.fuelCost,
      wearCost: result.wearCost,
      estimatedCost: result.estimatedCost,
    });
  }

  private extrasTotal(trip: VehicleTrip): number {
    return round((trip.tollsAmount ?? 0) + (trip.parkingAmount ?? 0), 2);
  }

  private extrasDescription(trip: VehicleTrip): string {
    return `Peajes y parqueadero — ${trip.description}`;
  }
}
