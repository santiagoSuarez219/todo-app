import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { SavingsGoalStatus } from '../../common/enums/savings-goal-status.enum';
import { Purchase } from './purchase.entity';

// spec-039: meta de ahorro (compra grande planeada a varios meses). Sus
// aportes se materializan como `Expense` (type ahorro, savingsMovement aporte)
// igual que las cuotas de una deuda. Los saldos y el progreso no son columnas:
// se derivan al leer (ver savings-balance.util.ts).
@Entity('savings_goals')
@Index('UQ_savings_goals_active_purchase', ['purchaseId'], {
  unique: true,
  where: `"status" = 'activa' AND "purchaseId" IS NOT NULL`,
})
@Check('CHK_savings_goals_target', '"targetAmount" > 0')
@Check('CHK_savings_goals_months', '"totalMonths" BETWEEN 1 AND 120')
export class SavingsGoal {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  targetAmount: number;

  @Column({ type: 'int' })
  totalMonths: number;

  @Column({ type: 'int' })
  startMonth: number;

  @Column({ type: 'int' })
  startYear: number;

  @Column({
    type: 'enum',
    enum: SavingsGoalStatus,
    default: SavingsGoalStatus.ACTIVE,
  })
  status: SavingsGoalStatus;

  @Column({ type: 'uuid', nullable: true })
  purchaseId: string | null;

  @ManyToOne(() => Purchase, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'purchaseId' })
  purchase: Purchase | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  completedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  cancelledAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
