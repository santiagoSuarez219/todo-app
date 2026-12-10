import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { numericTransformer } from '../../common/transformers/numeric.transformer';
import { Vehicle } from './vehicle.entity';
import { Expense } from '../../finances/entities/expense.entity';
import { VehicleMaintenanceItem } from './vehicle-maintenance-item.entity';

@Entity('vehicle_maintenance_records')
@Check('CHK_vehicle_maintenance_records_odometer', '"odometer" >= 0')
@Check('CHK_vehicle_maintenance_records_amount', '"amount" > 0')
export class VehicleMaintenanceRecord {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  vehicleId: string;

  @ManyToOne(() => Vehicle, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'vehicleId' })
  vehicle?: Vehicle;

  @Column({ type: 'uuid', nullable: true })
  itemId: string | null;

  @ManyToOne(() => VehicleMaintenanceItem, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'itemId' })
  item?: VehicleMaintenanceItem | null;

  @Column({ type: 'date' })
  date: string;

  @Column({ type: 'int', nullable: true })
  odometer: number | null;

  @Column({ type: 'varchar', length: 255 })
  description: string;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    transformer: numericTransformer,
  })
  amount: number;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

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
