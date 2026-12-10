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
import { numericTransformer } from '../../common/transformers/numeric.transformer';
import { Vehicle } from './vehicle.entity';
import { Expense } from '../../finances/entities/expense.entity';

@Entity('vehicle_refuels')
@Index('IDX_vehicle_refuels_vehicleId_odometer', ['vehicleId', 'odometer'])
@Check('CHK_vehicle_refuels_odometer', '"odometer" >= 0')
@Check('CHK_vehicle_refuels_gallons', '"gallons" > 0')
@Check('CHK_vehicle_refuels_price', '"pricePerGallon" > 0')
@Check('CHK_vehicle_refuels_total', '"totalAmount" > 0')
export class VehicleRefuel {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  vehicleId: string;

  @ManyToOne(() => Vehicle, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'vehicleId' })
  vehicle?: Vehicle;

  @Column({ type: 'date' })
  date: string;

  @Column({ type: 'int' })
  odometer: number;

  @Column({
    type: 'decimal',
    precision: 8,
    scale: 3,
    transformer: numericTransformer,
  })
  gallons: number;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    transformer: numericTransformer,
  })
  pricePerGallon: number;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    transformer: numericTransformer,
  })
  totalAmount: number;

  @Column({ type: 'boolean', default: true })
  isFullTank: boolean;

  @Column({ type: 'varchar', length: 120, nullable: true })
  station: string | null;

  @Column({ type: 'uuid', nullable: true })
  expenseId: string | null;

  @OneToOne(() => Expense, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'expenseId' })
  expense?: Expense | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
