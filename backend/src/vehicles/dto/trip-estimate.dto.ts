import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  Max,
  Min,
} from 'class-validator';

export class TripEstimateDto {
  @ApiProperty({ example: 12.5 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(100000)
  distanceKm: number;

  @ApiPropertyOptional({ example: 35 })
  @IsInt()
  @Min(0)
  @Max(100000)
  @IsOptional()
  durationMinutes?: number | null;

  @ApiPropertyOptional({ description: 'Precio alterno; no se persiste.' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(10_000_000)
  @IsOptional()
  fuelPricePerGallon?: number;
}
