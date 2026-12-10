import {
  Body,
  Controller,
  Get,
  Param,
  ParseEnumPipe,
  Put,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { FuelType } from '../common/enums/fuel-type.enum';
import { FuelPricesService } from './fuel-prices.service';
import { UpsertFuelPriceDto } from './dto/upsert-fuel-price.dto';

@ApiTags('vehicles / fuel prices')
@Controller('fuel-prices')
export class FuelPricesController {
  constructor(private readonly fuelPricesService: FuelPricesService) {}

  @Get()
  findAll() {
    return this.fuelPricesService.findAll();
  }

  @Put(':fuelType')
  upsert(
    @Param('fuelType', new ParseEnumPipe(FuelType)) fuelType: FuelType,
    @Body() dto: UpsertFuelPriceDto,
  ) {
    return this.fuelPricesService.upsert(fuelType, dto);
  }
}
