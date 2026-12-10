import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateMaintenanceItemDto {
  @ApiProperty({ example: 'Cambio de aceite', maxLength: 120 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @ApiProperty({ example: 10000 })
  @IsInt()
  @IsPositive()
  @Max(10_000_000)
  intervalKm: number;

  @ApiProperty({ example: 200000 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9_999_999_999)
  price: number;

  @ApiPropertyOptional({ default: true })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  notes?: string | null;
}

export class UpdateMaintenanceItemDto extends PartialType(
  CreateMaintenanceItemDto,
) {}
