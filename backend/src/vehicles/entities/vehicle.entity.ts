import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { FuelType } from '../../common/enums/fuel-type.enum';
import { numericTransformer } from '../../common/transformers/numeric.transformer';
import { Debt } from '../../finances/entities/debt.entity';

@Entity('vehicles')
@Check('CHK_vehicles_city_efficiency', '"cityKmPerGallon" > 0')
@Check('CHK_vehicles_highway_efficiency', '"highwayKmPerGallon" > 0')
@Check('CHK_vehicles_congestion_speed', '"congestionSpeedKmh" > 0')
@Check('CHK_vehicles_speed_order', '"freeFlowSpeedKmh" > "congestionSpeedKmh"')
@Check('CHK_vehicles_initial_odometer', '"initialOdometer" >= 0')
export class Vehicle {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 10, nullable: true })
  plate: string | null;

  @Column({ type: 'enum', enum: FuelType, enumName: 'fuel_type_enum' })
  fuelType: FuelType;

  @Column({
    type: 'decimal',
    precision: 6,
    scale: 2,
    transformer: numericTransformer,
  })
  cityKmPerGallon: number;

  @Column({
    type: 'decimal',
    precision: 6,
    scale: 2,
    transformer: numericTransformer,
  })
  highwayKmPerGallon: number;

  @Column({
    type: 'decimal',
    precision: 5,
    scale: 1,
    default: 15,
    transformer: numericTransformer,
  })
  congestionSpeedKmh: number;

  @Column({
    type: 'decimal',
    precision: 5,
    scale: 1,
    default: 60,
    transformer: numericTransformer,
  })
  freeFlowSpeedKmh: number;

  @Column({ type: 'int', nullable: true })
  initialOdometer: number | null;

  @Column({ type: 'uuid', nullable: true })
  debtId: string | null;

  @ManyToOne(() => Debt, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'debtId' })
  debt?: Debt | null;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
