import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Debt } from '../finances/entities/debt.entity';
import { FuelType } from '../common/enums/fuel-type.enum';
import { Vehicle } from './entities/vehicle.entity';
import { FuelPrice } from './entities/fuel-price.entity';
import { VehicleMaintenanceItem } from './entities/vehicle-maintenance-item.entity';
import { VehicleRefuel } from './entities/vehicle-refuel.entity';
import { VehicleMaintenanceRecord } from './entities/vehicle-maintenance-record.entity';
import { CreateVehicleDto } from './dto/create-vehicle.dto';
import { UpdateVehicleDto } from './dto/update-vehicle.dto';
import { TripEstimateDto } from './dto/trip-estimate.dto';
import {
  calculateTripCost,
  computeWearCostPerKm,
  round,
  TripCostResult,
} from './trip-cost.util';
import { computeRefuelEfficiency } from './refuel-efficiency.util';
import { definedOnly, rejectNulls } from './reject-nulls';

export interface VehicleWithStats extends Vehicle {
  currentOdometer: number | null;
  wearCostPerKm: number;
  currentFuelPrice: number | null;
  realKmPerGallon: number | null;
}

export interface TripEstimate extends TripCostResult {
  fuelPricePerGallon: number | null;
  fuelPriceSource: 'current' | 'override' | null;
}

@Injectable()
export class VehiclesService {
  constructor(
    @InjectRepository(Vehicle)
    private readonly vehiclesRepository: Repository<Vehicle>,
  ) {}

  async create(dto: CreateVehicleDto): Promise<VehicleWithStats> {
    const vehicle = this.vehiclesRepository.create({
      congestionSpeedKmh: 15,
      freeFlowSpeedKmh: 60,
      ...definedOnly(dto),
    });
    this.assertSpeedOrder(vehicle);
    await this.assertDebtExists(vehicle.debtId);
    const saved = await this.vehiclesRepository.save(vehicle);
    return this.findOne(saved.id);
  }

  async findAll(includeInactive = false): Promise<VehicleWithStats[]> {
    const vehicles = await this.vehiclesRepository.find({
      where: includeInactive ? {} : { isActive: true },
      order: { createdAt: 'ASC' },
    });
    return Promise.all(vehicles.map((v) => this.withStats(v)));
  }

  async findOne(id: string): Promise<VehicleWithStats> {
    return this.withStats(await this.getOrThrow(id));
  }

  async update(id: string, dto: UpdateVehicleDto): Promise<VehicleWithStats> {
    rejectNulls(dto, ['plate', 'initialOdometer', 'debtId', 'notes']);
    const vehicle = await this.getOrThrow(id);
    Object.assign(vehicle, definedOnly(dto));
    this.assertSpeedOrder(vehicle);
    if (dto.debtId) await this.assertDebtExists(dto.debtId);
    await this.vehiclesRepository.save(vehicle);
    return this.findOne(id);
  }

  async remove(id: string): Promise<void> {
    await this.vehiclesRepository.remove(await this.getOrThrow(id));
  }

  /** Calculadora: no persiste nada. Funciona con vehículos inactivos. */
  async estimateTrip(id: string, dto: TripEstimateDto): Promise<TripEstimate> {
    const vehicle = await this.getOrThrow(id);
    const current = dto.fuelPricePerGallon
      ? null
      : await this.findFuelPrice(vehicle.fuelType);
    const price = dto.fuelPricePerGallon ?? current?.pricePerGallon ?? null;
    const result = calculateTripCost({
      distanceKm: dto.distanceKm,
      durationMinutes: dto.durationMinutes,
      cityKmPerGallon: vehicle.cityKmPerGallon,
      highwayKmPerGallon: vehicle.highwayKmPerGallon,
      congestionSpeedKmh: vehicle.congestionSpeedKmh,
      freeFlowSpeedKmh: vehicle.freeFlowSpeedKmh,
      fuelPricePerGallon: price,
      maintenanceItems: await this.findMaintenanceItems(id),
    });
    return {
      ...result,
      fuelPricePerGallon: price,
      fuelPriceSource: dto.fuelPricePerGallon
        ? 'override'
        : current
          ? 'current'
          : null,
    };
  }

  async getOrThrow(id: string): Promise<Vehicle> {
    const vehicle = await this.vehiclesRepository.findOneBy({ id });
    if (!vehicle) throw new NotFoundException(`Vehicle ${id} not found`);
    return vehicle;
  }

  /** Vehículo en el que se pueden registrar trayectos y tanqueos. */
  async getActiveOrThrow(id: string): Promise<Vehicle> {
    const vehicle = await this.getOrThrow(id);
    if (!vehicle.isActive) {
      throw new BadRequestException(
        'El vehículo está archivado: no admite trayectos ni tanqueos nuevos.',
      );
    }
    return vehicle;
  }

  findFuelPrice(fuelType: FuelType): Promise<FuelPrice | null> {
    return this.vehiclesRepository.manager.findOneBy(FuelPrice, { fuelType });
  }

  findMaintenanceItems(vehicleId: string): Promise<VehicleMaintenanceItem[]> {
    return this.vehiclesRepository.manager.findBy(VehicleMaintenanceItem, {
      vehicleId,
    });
  }

  private async withStats(vehicle: Vehicle): Promise<VehicleWithStats> {
    const { manager } = this.vehiclesRepository;
    const vehicleId = vehicle.id;
    const [items, price, refuels, records] = await Promise.all([
      this.findMaintenanceItems(vehicleId),
      this.findFuelPrice(vehicle.fuelType),
      manager.findBy(VehicleRefuel, { vehicleId }),
      manager.findBy(VehicleMaintenanceRecord, { vehicleId }),
    ]);
    const odometers = [
      vehicle.initialOdometer,
      ...refuels.map((r) => r.odometer),
      ...records.map((r) => r.odometer),
    ].filter((o): o is number => o != null);

    return {
      ...vehicle,
      currentOdometer: odometers.length ? Math.max(...odometers) : null,
      wearCostPerKm: round(computeWearCostPerKm(items), 4),
      currentFuelPrice: price?.pricePerGallon ?? null,
      realKmPerGallon: computeRefuelEfficiency(refuels).averageKmPerGallon,
    };
  }

  private assertSpeedOrder(vehicle: Vehicle): void {
    if (vehicle.freeFlowSpeedKmh <= vehicle.congestionSpeedKmh) {
      throw new BadRequestException(
        'freeFlowSpeedKmh debe ser mayor que congestionSpeedKmh.',
      );
    }
  }

  private async assertDebtExists(debtId?: string | null): Promise<void> {
    if (!debtId) return;
    const exists = await this.vehiclesRepository.manager.existsBy(Debt, {
      id: debtId,
    });
    if (!exists) throw new NotFoundException(`Debt ${debtId} not found`);
  }
}
