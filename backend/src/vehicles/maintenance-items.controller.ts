import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { VehicleMaintenanceService } from './vehicle-maintenance.service';
import {
  CreateMaintenanceItemDto,
  UpdateMaintenanceItemDto,
} from './dto/maintenance-item.dto';

@ApiTags('vehicles / maintenance items')
@Controller('vehicles/:vehicleId/maintenance-items')
export class MaintenanceItemsController {
  constructor(private readonly service: VehicleMaintenanceService) {}

  @Post()
  create(
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Body() dto: CreateMaintenanceItemDto,
  ) {
    return this.service.create(vehicleId, dto);
  }

  @Get()
  findAll(@Param('vehicleId', ParseUUIDPipe) vehicleId: string) {
    return this.service.findAll(vehicleId);
  }

  @Get(':itemId')
  findOne(
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ) {
    return this.service.findOne(vehicleId, itemId);
  }

  @Patch(':itemId')
  update(
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: UpdateMaintenanceItemDto,
  ) {
    return this.service.update(vehicleId, itemId, dto);
  }

  @Delete(':itemId')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ) {
    return this.service.remove(vehicleId, itemId);
  }
}
