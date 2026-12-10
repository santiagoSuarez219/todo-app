import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { FuelType } from '../../common/enums/fuel-type.enum';
import { numericTransformer } from '../../common/transformers/numeric.transformer';
import { Vehicle } from './vehicle.entity';
import { Expense } from '../../finances/entities/expense.entity';

@Entity('vehicle_trips')
@Index('IDX_vehicle_trips_vehicleId_date', ['vehicleId', 'date'])
@Check('CHK_vehicle_trips_distance', '"distanceKm" > 0')
@Check('CHK_vehicle_trips_duration', '"durationMinutes" >= 0')
@Check('CHK_vehicle_trips_tolls', '"tollsAmount" >= 0')
@Check('CHK_vehicle_trips_parking', '"parkingAmount" >= 0')
export class VehicleTrip {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  vehicleId: string;

  @ManyToOne(() => Vehicle, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'vehicleId' })
  vehicle?: Vehicle;

  @Column({ type: 'date' })
  date: string;

  @Column({ type: 'varchar', length: 255 })
  description: string;

  @Column({ type: 'varchar', length: 120, nullable: true })
  origin: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  destination: string | null;

  @Column({
    type: 'decimal',
    precision: 8,
    scale: 2,
    transformer: numericTransformer,
  })
  distanceKm: number;

  @Column({ type: 'int', nullable: true })
  durationMinutes: number | null;

  // Snapshot de las condiciones usadas para el estimado.
  @Column({ type: 'enum', enum: FuelType, enumName: 'fuel_type_enum' })
  fuelType: FuelType;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    transformer: numericTransformer,
  })
  fuelPricePerGallon: number;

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
    transformer: numericTransformer,
  })
  congestionSpeedKmh: number;

  @Column({
    type: 'decimal',
    precision: 5,
    scale: 1,
    transformer: numericTransformer,
  })
  freeFlowSpeedKmh: number;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 4,
    transformer: numericTransformer,
  })
  wearCostPerKm: number;

  // Resultado del cálculo.
  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    transformer: numericTransformer,
    nullable: true,
  })
  avgSpeedKmh: number | null;

  @Column({
    type: 'decimal',
    precision: 8,
    scale: 4,
    transformer: numericTransformer,
  })
  effectiveKmPerGallon: number;

  @Column({
    type: 'decimal',
    precision: 8,
    scale: 3,
    transformer: numericTransformer,
  })
  gallonsEstimated: number;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    transformer: numericTransformer,
  })
  fuelCost: number;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    transformer: numericTransformer,
  })
  wearCost: number;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    transformer: numericTransformer,
  })
  estimatedCost: number;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    transformer: numericTransformer,
    nullable: true,
  })
  tollsAmount: number | null;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    transformer: numericTransformer,
    nullable: true,
  })
  parkingAmount: number | null;

  @Column({ type: 'uuid', nullable: true })
  extrasExpenseId: string | null;

  @OneToOne(() => Expense, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'extrasExpenseId' })
  extrasExpense?: Expense | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
