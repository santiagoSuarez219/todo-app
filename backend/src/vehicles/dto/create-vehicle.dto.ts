import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { FuelType } from '../../common/enums/fuel-type.enum';

export class CreateVehicleDto {
  @ApiProperty({ example: 'Mazda 2', maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ example: 'ABC123', maxLength: 10 })
  @IsString()
  @MaxLength(10)
  @IsOptional()
  plate?: string | null;

  @ApiProperty({ enum: FuelType })
  @IsEnum(FuelType)
  fuelType: FuelType;

  @ApiProperty({ example: 38, description: 'km/galón en trancón' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(9999)
  cityKmPerGallon: number;

  @ApiProperty({ example: 55, description: 'km/galón en flujo libre' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(9999)
  highwayKmPerGallon: number;

  @ApiPropertyOptional({ default: 15 })
  @IsNumber({ maxDecimalPlaces: 1 })
  @IsPositive()
  @Max(999)
  @IsOptional()
  congestionSpeedKmh?: number;

  @ApiPropertyOptional({ default: 60 })
  @IsNumber({ maxDecimalPlaces: 1 })
  @IsPositive()
  @Max(999)
  @IsOptional()
  freeFlowSpeedKmh?: number;

  @ApiPropertyOptional({ example: 12000 })
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  @IsOptional()
  initialOdometer?: number | null;

  @ApiPropertyOptional({ description: 'Deuda (crédito) del vehículo' })
  @IsUUID()
  @IsOptional()
  debtId?: string | null;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  notes?: string | null;
}
