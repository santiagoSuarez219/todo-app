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
import { VehicleTripsService } from './vehicle-trips.service';
import { CreateTripDto, UpdateTripDto } from './dto/trip.dto';
import { VehicleRecordsQueryDto } from './dto/vehicles-query.dto';

@ApiTags('vehicles / trips')
@Controller('vehicles/:vehicleId/trips')
export class TripsController {
  constructor(private readonly service: VehicleTripsService) {}

  @Post()
  create(
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Body() dto: CreateTripDto,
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

  @Get(':tripId')
  findOne(
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
  ) {
    return this.service.findOne(vehicleId, tripId);
  }

  @Patch(':tripId')
  update(
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Body() dto: UpdateTripDto,
  ) {
    return this.service.update(vehicleId, tripId, dto);
  }

  @Delete(':tripId')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
  ) {
    return this.service.remove(vehicleId, tripId);
  }
}
