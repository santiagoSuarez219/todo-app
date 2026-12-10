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
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { VehiclesService } from './vehicles.service';
import { VehicleSummaryService } from './vehicle-summary.service';
import { CreateVehicleDto } from './dto/create-vehicle.dto';
import { UpdateVehicleDto } from './dto/update-vehicle.dto';
import { TripEstimateDto } from './dto/trip-estimate.dto';
import {
  VehiclesQueryDto,
  VehicleSummaryQueryDto,
} from './dto/vehicles-query.dto';

@ApiTags('vehicles')
@Controller('vehicles')
export class VehiclesController {
  constructor(
    private readonly vehiclesService: VehiclesService,
    private readonly summaryService: VehicleSummaryService,
  ) {}

  @Post()
  create(@Body() dto: CreateVehicleDto) {
    return this.vehiclesService.create(dto);
  }

  @Get()
  findAll(@Query() { includeInactive }: VehiclesQueryDto) {
    return this.vehiclesService.findAll(includeInactive);
  }

  // Declarado antes de `:id` para que no lo capture esa ruta.
  @Get('monthly-summary')
  @ApiOperation({ summary: 'Resumen mensual de los vehículos activos' })
  summaries(@Query() { year, month }: VehicleSummaryQueryDto) {
    return this.summaryService.findAll(year, month);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.vehiclesService.findOne(id);
  }

  @Get(':id/monthly-summary')
  summary(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() { year, month }: VehicleSummaryQueryDto,
  ) {
    return this.summaryService.findOne(id, year, month);
  }

  @Post(':id/trip-estimate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Calculadora de costo (no persiste)' })
  estimate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TripEstimateDto,
  ) {
    return this.vehiclesService.estimateTrip(id, dto);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateVehicleDto,
  ) {
    return this.vehiclesService.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.vehiclesService.remove(id);
  }
}
