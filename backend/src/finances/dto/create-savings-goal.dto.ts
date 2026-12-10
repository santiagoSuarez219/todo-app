import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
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

export class CreateSavingsGoalDto {
  @ApiProperty({ example: 'Viaje a Cartagena', maxLength: 255 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @ApiProperty({ example: 3000000, description: 'Monto total a juntar (COP).' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  targetAmount: number;

  @ApiProperty({ example: 6, minimum: 1, maximum: 120 })
  @IsInt()
  @Min(1)
  @Max(120)
  totalMonths: number;

  @ApiProperty({ example: 1, minimum: 1, maximum: 12 })
  @IsInt()
  @Min(1)
  @Max(12)
  startMonth: number;

  @ApiProperty({ example: 2027 })
  @IsInt()
  @Min(2000)
  startYear: number;

  @ApiPropertyOptional({
    example: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
    description: 'Deseo (Purchase) `pendiente` al que se vincula la meta.',
  })
  @IsUUID()
  @IsOptional()
  purchaseId?: string;

  @ApiPropertyOptional({ example: 'Para diciembre' })
  @IsString()
  @IsOptional()
  notes?: string;
}
