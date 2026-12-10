import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { VehicleMaintenanceRecord } from './entities/vehicle-maintenance-record.entity';
import { VehicleMaintenanceItem } from './entities/vehicle-maintenance-item.entity';
import {
  CreateMaintenanceRecordDto,
  UpdateMaintenanceRecordDto,
} from './dto/maintenance-record.dto';
import { VehicleRecordsQueryDto } from './dto/vehicles-query.dto';
import { VehiclesService } from './vehicles.service';
import { VehicleMaintenanceService } from './vehicle-maintenance.service';
import { VehicleExpensesService } from './vehicle-expenses.service';
import { definedOnly, rejectNulls } from './reject-nulls';
import { filterByRecordDate } from './dates';

/** Mantenimientos realizados (el gasto real). */
@Injectable()
export class VehicleMaintenanceRecordsService {
  constructor(
    @InjectRepository(VehicleMaintenanceRecord)
    private readonly recordsRepository: Repository<VehicleMaintenanceRecord>,
    private readonly vehiclesService: VehiclesService,
    private readonly itemsService: VehicleMaintenanceService,
    private readonly vehicleExpenses: VehicleExpensesService,
  ) {}

  async create(
    vehicleId: string,
    dto: CreateMaintenanceRecordDto,
  ): Promise<VehicleMaintenanceRecord> {
    await this.vehiclesService.getOrThrow(vehicleId);
    const { expenseType, creditCardId, updateCatalogPrice, ...data } = dto;
    if (updateCatalogPrice && !dto.itemId) {
      throw new BadRequestException('updateCatalogPrice requiere itemId.');
    }
    if (dto.itemId) await this.itemsService.findOne(vehicleId, dto.itemId);
    const record = this.recordsRepository.create({
      ...definedOnly(data),
      vehicleId,
    });

    const id = await this.recordsRepository.manager.transaction(
      async (manager) => {
        record.expenseId = await this.vehicleExpenses.create(manager, {
          vehicleId,
          date: record.date,
          amount: record.amount,
          description: record.description,
          expenseType,
          creditCardId,
        });
        if (updateCatalogPrice) {
          await manager.update(
            VehicleMaintenanceItem,
            { id: dto.itemId! },
            { price: record.amount },
          );
        }
        return (await manager.save(record)).id;
      },
    );
    return this.findOne(vehicleId, id);
  }

  async findAll(
    vehicleId: string,
    { page = 1, limit = 20, year, month }: VehicleRecordsQueryDto,
  ): Promise<VehicleMaintenanceRecord[]> {
    await this.vehiclesService.getOrThrow(vehicleId);
    const qb = this.recordsRepository
      .createQueryBuilder('record')
      .where('record.vehicleId = :vehicleId', { vehicleId })
      .orderBy('record.date', 'DESC')
      .addOrderBy('record.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);
    return filterByRecordDate(qb, 'record', year, month).getMany();
  }

  async findOne(
    vehicleId: string,
    recordId: string,
  ): Promise<VehicleMaintenanceRecord> {
    const record = await this.recordsRepository.findOneBy({
      id: recordId,
      vehicleId,
    });
    if (!record) {
      throw new NotFoundException(`MaintenanceRecord ${recordId} not found`);
    }
    return record;
  }

  async update(
    vehicleId: string,
    recordId: string,
    dto: UpdateMaintenanceRecordDto,
  ): Promise<VehicleMaintenanceRecord> {
    rejectNulls(dto, ['itemId', 'odometer', 'notes']);
    const record = await this.findOne(vehicleId, recordId);
    const previous = { ...record };
    const { expenseType, creditCardId, ...data } = dto;
    if (dto.itemId) await this.itemsService.findOne(vehicleId, dto.itemId);
    Object.assign(record, definedOnly(data));

    await this.recordsRepository.manager.transaction(async (manager) => {
      await manager.save(record);
      await this.vehicleExpenses.update(manager, record.expenseId, {
        ...(record.amount !== previous.amount && { amount: record.amount }),
        ...(record.date !== previous.date && { date: record.date }),
        ...(record.description !== previous.description && {
          description: record.description,
        }),
        expenseType,
        creditCardId,
      });
    });
    return this.findOne(vehicleId, recordId);
  }

  async remove(vehicleId: string, recordId: string): Promise<void> {
    const record = await this.findOne(vehicleId, recordId);
    await this.recordsRepository.manager.transaction(async (manager) => {
      const { expenseId } = record;
      await manager.remove(record);
      await this.vehicleExpenses.remove(manager, expenseId);
    });
  }
}
