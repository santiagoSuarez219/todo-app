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
import { VehicleRefuelsService } from './vehicle-refuels.service';
import { CreateRefuelDto, UpdateRefuelDto } from './dto/refuel.dto';
import { VehicleRecordsQueryDto } from './dto/vehicles-query.dto';

@ApiTags('vehicles / refuels')
@Controller('vehicles/:vehicleId/refuels')
export class RefuelsController {
  constructor(private readonly service: VehicleRefuelsService) {}

  @Post()
  create(
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Body() dto: CreateRefuelDto,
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

  @Get(':refuelId')
  findOne(
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Param('refuelId', ParseUUIDPipe) refuelId: string,
  ) {
    return this.service.findOne(vehicleId, refuelId);
  }

  @Patch(':refuelId')
  update(
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Param('refuelId', ParseUUIDPipe) refuelId: string,
    @Body() dto: UpdateRefuelDto,
  ) {
    return this.service.update(vehicleId, refuelId, dto);
  }

  @Delete(':refuelId')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Param('refuelId', ParseUUIDPipe) refuelId: string,
  ) {
    return this.service.remove(vehicleId, refuelId);
  }
}
