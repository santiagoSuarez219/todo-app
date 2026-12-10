import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { VehicleMaintenanceItem } from './entities/vehicle-maintenance-item.entity';
import {
  CreateMaintenanceItemDto,
  UpdateMaintenanceItemDto,
} from './dto/maintenance-item.dto';
import { VehiclesService } from './vehicles.service';
import { definedOnly, rejectNulls } from './reject-nulls';

/** Catálogo de mantenimiento por intervalo de cada vehículo. */
@Injectable()
export class VehicleMaintenanceService {
  constructor(
    @InjectRepository(VehicleMaintenanceItem)
    private readonly itemsRepository: Repository<VehicleMaintenanceItem>,
    private readonly vehiclesService: VehiclesService,
  ) {}

  async create(
    vehicleId: string,
    dto: CreateMaintenanceItemDto,
  ): Promise<VehicleMaintenanceItem> {
    await this.vehiclesService.getOrThrow(vehicleId);
    const saved = await this.itemsRepository.save(
      this.itemsRepository.create({ ...definedOnly(dto), vehicleId }),
    );
    return this.findOne(vehicleId, saved.id);
  }

  async findAll(vehicleId: string): Promise<VehicleMaintenanceItem[]> {
    await this.vehiclesService.getOrThrow(vehicleId);
    return this.itemsRepository.find({
      where: { vehicleId },
      order: { createdAt: 'ASC' },
    });
  }

  async findOne(
    vehicleId: string,
    itemId: string,
  ): Promise<VehicleMaintenanceItem> {
    const item = await this.itemsRepository.findOneBy({
      id: itemId,
      vehicleId,
    });
    if (!item) {
      throw new NotFoundException(`MaintenanceItem ${itemId} not found`);
    }
    return item;
  }

  async update(
    vehicleId: string,
    itemId: string,
    dto: UpdateMaintenanceItemDto,
  ): Promise<VehicleMaintenanceItem> {
    rejectNulls(dto, ['notes']);
    const item = await this.findOne(vehicleId, itemId);
    Object.assign(item, definedOnly(dto));
    await this.itemsRepository.save(item);
    return this.findOne(vehicleId, itemId);
  }

  async remove(vehicleId: string, itemId: string): Promise<void> {
    await this.itemsRepository.remove(await this.findOne(vehicleId, itemId));
  }
}
