import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { FuelType } from '../../common/enums/fuel-type.enum';
import { numericTransformer } from '../../common/transformers/numeric.transformer';
import { FuelPriceSource } from '../../common/enums/fuel-price-source.enum';

@Entity('fuel_prices')
@Index('UQ_fuel_prices_fuelType', ['fuelType'], { unique: true })
@Check('CHK_fuel_prices_price', '"pricePerGallon" > 0')
@Check('CHK_fuel_prices_source', `"source" IN ('manual', 'refuel')`)
export class FuelPrice {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'enum', enum: FuelType, enumName: 'fuel_type_enum' })
  fuelType: FuelType;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    transformer: numericTransformer,
  })
  pricePerGallon: number;

  @Column({ type: 'date' })
  effectiveDate: string;

  @Column({ type: 'varchar', length: 10 })
  source: FuelPriceSource;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
