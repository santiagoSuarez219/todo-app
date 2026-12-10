import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { VehicleRefuel } from './entities/vehicle-refuel.entity';
import { Vehicle } from './entities/vehicle.entity';
import { CreateRefuelDto, UpdateRefuelDto } from './dto/refuel.dto';
import { VehicleRecordsQueryDto } from './dto/vehicles-query.dto';
import { VehiclesService } from './vehicles.service';
import { VehicleExpensesService } from './vehicle-expenses.service';
import { FuelPricesService } from './fuel-prices.service';
import { computeRefuelEfficiency } from './refuel-efficiency.util';
import { round } from './trip-cost.util';
import { definedOnly, rejectNulls } from './reject-nulls';
import { filterByRecordDate } from './dates';

export type RefuelWithEfficiency = VehicleRefuel & {
  realKmPerGallon: number | null;
};

@Injectable()
export class VehicleRefuelsService {
  constructor(
    @InjectRepository(VehicleRefuel)
    private readonly refuelsRepository: Repository<VehicleRefuel>,
    private readonly vehiclesService: VehiclesService,
    private readonly vehicleExpenses: VehicleExpensesService,
    private readonly fuelPricesService: FuelPricesService,
  ) {}

  async create(
    vehicleId: string,
    dto: CreateRefuelDto,
  ): Promise<RefuelWithEfficiency> {
    const vehicle = await this.vehiclesService.getActiveOrThrow(vehicleId);
    const { expenseType, creditCardId, ...data } = dto;
    const refuel = this.refuelsRepository.create({
      ...definedOnly(data),
      vehicleId,
      pricePerGallon:
        dto.pricePerGallon ?? round(dto.totalAmount / dto.gallons, 2),
    });
    await this.assertOdometer(refuel);

    const id = await this.refuelsRepository.manager.transaction(
      async (manager) => {
        refuel.expenseId = await this.vehicleExpenses.create(manager, {
          vehicleId,
          date: refuel.date,
          amount: refuel.totalAmount,
          description: this.expenseDescription(vehicle, refuel),
          expenseType,
          creditCardId,
        });
        await this.fuelPricesService.applyRefuelPrice(
          manager,
          vehicle.fuelType,
          refuel.pricePerGallon,
          refuel.date,
        );
        return (await manager.save(refuel)).id;
      },
    );
    return this.findOne(vehicleId, id);
  }

  async findAll(
    vehicleId: string,
    { page = 1, limit = 20, year, month }: VehicleRecordsQueryDto,
  ): Promise<RefuelWithEfficiency[]> {
    await this.vehiclesService.getOrThrow(vehicleId);
    const qb = this.refuelsRepository
      .createQueryBuilder('refuel')
      .where('refuel.vehicleId = :vehicleId', { vehicleId })
      .orderBy('refuel.date', 'DESC')
      .addOrderBy('refuel.odometer', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);
    const refuels = await filterByRecordDate(
      qb,
      'refuel',
      year,
      month,
    ).getMany();
    return this.withEfficiency(vehicleId, refuels);
  }

  async findOne(
    vehicleId: string,
    refuelId: string,
  ): Promise<RefuelWithEfficiency> {
    const refuel = await this.getOrThrow(vehicleId, refuelId);
    return (await this.withEfficiency(vehicleId, [refuel]))[0];
  }

  async update(
    vehicleId: string,
    refuelId: string,
    dto: UpdateRefuelDto,
  ): Promise<RefuelWithEfficiency> {
    rejectNulls(dto, ['station']);
    const vehicle = await this.vehiclesService.getOrThrow(vehicleId);
    const refuel = await this.getOrThrow(vehicleId, refuelId);
    const previous = { ...refuel };
    const { expenseType, creditCardId, ...data } = dto;
    Object.assign(refuel, definedOnly(data));

    const amountsChanged =
      refuel.totalAmount !== previous.totalAmount ||
      refuel.gallons !== previous.gallons;
    if (dto.pricePerGallon === undefined && amountsChanged) {
      refuel.pricePerGallon = round(refuel.totalAmount / refuel.gallons, 2);
    }
    if (
      refuel.odometer !== previous.odometer ||
      refuel.date !== previous.date
    ) {
      await this.assertOdometer(refuel);
    }

    await this.refuelsRepository.manager.transaction(async (manager) => {
      await manager.save(refuel);
      await this.vehicleExpenses.update(manager, refuel.expenseId, {
        ...(refuel.totalAmount !== previous.totalAmount && {
          amount: refuel.totalAmount,
        }),
        ...(refuel.date !== previous.date && { date: refuel.date }),
        ...(refuel.gallons !== previous.gallons && {
          description: this.expenseDescription(vehicle, refuel),
        }),
        expenseType,
        creditCardId,
      });
      if (
        refuel.pricePerGallon !== previous.pricePerGallon ||
        refuel.date !== previous.date
      ) {
        await this.fuelPricesService.applyRefuelPrice(
          manager,
          vehicle.fuelType,
          refuel.pricePerGallon,
          refuel.date,
        );
      }
    });
    return this.findOne(vehicleId, refuelId);
  }

  async remove(vehicleId: string, refuelId: string): Promise<void> {
    const refuel = await this.getOrThrow(vehicleId, refuelId);
    await this.refuelsRepository.manager.transaction(async (manager) => {
      const { expenseId } = refuel;
      await manager.remove(refuel);
      await this.vehicleExpenses.remove(manager, expenseId);
    });
  }

  private async getOrThrow(
    vehicleId: string,
    refuelId: string,
  ): Promise<VehicleRefuel> {
    const refuel = await this.refuelsRepository.findOneBy({
      id: refuelId,
      vehicleId,
    });
    if (!refuel) throw new NotFoundException(`Refuel ${refuelId} not found`);
    return refuel;
  }

  // El rendimiento se calcula sobre todo el historial, no sobre el filtro.
  private async withEfficiency(
    vehicleId: string,
    refuels: VehicleRefuel[],
  ): Promise<RefuelWithEfficiency[]> {
    const all = await this.refuelsRepository.findBy({ vehicleId });
    const { byRefuelId } = computeRefuelEfficiency(all);
    return refuels.map((r) => ({
      ...r,
      realKmPerGallon: byRefuelId[r.id] ?? null,
    }));
  }

  /** El odómetro no puede decrecer respecto al orden de las fechas. */
  private async assertOdometer(refuel: VehicleRefuel): Promise<void> {
    const others = await this.refuelsRepository.findBy({
      vehicleId: refuel.vehicleId,
    });
    const conflict = others.some(
      (other) =>
        other.id !== refuel.id &&
        ((other.date < refuel.date && other.odometer > refuel.odometer) ||
          (other.date > refuel.date && other.odometer < refuel.odometer)),
    );
    if (conflict) {
      throw new BadRequestException(
        'El odómetro no es coherente con los tanqueos de otras fechas.',
      );
    }
  }

  private expenseDescription(vehicle: Vehicle, refuel: VehicleRefuel): string {
    return `Tanqueo ${vehicle.name} — ${refuel.gallons} gal`;
  }
}
