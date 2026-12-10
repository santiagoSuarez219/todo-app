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
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { VehicleMaintenanceRecordsService } from './vehicle-maintenance-records.service';
import {
  CreateMaintenanceRecordDto,
  UpdateMaintenanceRecordDto,
} from './dto/maintenance-record.dto';
import { VehicleRecordsQueryDto } from './dto/vehicles-query.dto';

@ApiTags('vehicles / maintenance records')
@Controller('vehicles/:vehicleId/maintenance-records')
export class MaintenanceRecordsController {
  constructor(private readonly service: VehicleMaintenanceRecordsService) {}

  @Post()
  create(
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Body() dto: CreateMaintenanceRecordDto,
  ) {
    return this.service.create(vehicleId, dto);
  }

  @Get()
  findAll(
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Query() query: VehicleRecordsQueryDto,
  ) {
    return this.service.findAll(vehicleId, query);
  }

  @Get(':recordId')
  findOne(
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Param('recordId', ParseUUIDPipe) recordId: string,
  ) {
    return this.service.findOne(vehicleId, recordId);
  }

  @Patch(':recordId')
  update(
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Param('recordId', ParseUUIDPipe) recordId: string,
    @Body() dto: UpdateMaintenanceRecordDto,
  ) {
    return this.service.update(vehicleId, recordId, dto);
  }

  @Delete(':recordId')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Param('recordId', ParseUUIDPipe) recordId: string,
  ) {
    return this.service.remove(vehicleId, recordId);
  }
}
