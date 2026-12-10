import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { FuelPriceSource } from '../common/enums/fuel-price-source.enum';
import { FuelType } from '../common/enums/fuel-type.enum';
import { FuelPrice } from './entities/fuel-price.entity';
import { UpsertFuelPriceDto } from './dto/upsert-fuel-price.dto';
import { today } from './dates';

@Injectable()
export class FuelPricesService {
  constructor(
    @InjectRepository(FuelPrice)
    private readonly fuelPricesRepository: Repository<FuelPrice>,
  ) {}

  findAll(): Promise<FuelPrice[]> {
    return this.fuelPricesRepository.find({ order: { fuelType: 'ASC' } });
  }

  findByType(fuelType: FuelType): Promise<FuelPrice | null> {
    return this.fuelPricesRepository.findOneBy({ fuelType });
  }

  async upsert(
    fuelType: FuelType,
    dto: UpsertFuelPriceDto,
  ): Promise<FuelPrice> {
    return this.save(this.fuelPricesRepository.manager, {
      fuelType,
      pricePerGallon: dto.pricePerGallon,
      effectiveDate: dto.effectiveDate ?? today(),
      source: FuelPriceSource.MANUAL,
    });
  }

  /** Un tanqueo solo actualiza el precio si no es anterior al vigente. */
  async applyRefuelPrice(
    manager: EntityManager,
    fuelType: FuelType,
    pricePerGallon: number,
    date: string,
  ): Promise<void> {
    const current = await manager.findOneBy(FuelPrice, { fuelType });
    if (current && date < current.effectiveDate) return;
    await this.save(manager, {
      fuelType,
      pricePerGallon,
      effectiveDate: date,
      source: FuelPriceSource.REFUEL,
    });
  }

  private async save(
    manager: EntityManager,
    values: Pick<
      FuelPrice,
      'fuelType' | 'pricePerGallon' | 'effectiveDate' | 'source'
    >,
  ): Promise<FuelPrice> {
    await manager.upsert(FuelPrice, values, ['fuelType']);
    return manager.findOneByOrFail(FuelPrice, { fuelType: values.fuelType });
  }
}
