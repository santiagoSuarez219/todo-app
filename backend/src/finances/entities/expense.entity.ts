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
import { ExpenseType } from '../../common/enums/expense-type.enum';
import { CreditCard } from './credit-card.entity';
import { Budget } from './budget.entity';
import { Debt } from './debt.entity';
import { SavingsGoal } from './savings-goal.entity';
import { SavingsMovement } from '../../common/enums/savings-movement.enum';
import { Vehicle } from '../../vehicles/entities/vehicle.entity';

// spec-035: Expense absorbe a BudgetItem — una sola entidad para gastos
// planeados (`plannedAmount`) y ejecutados (`amount` + `date`), que pueden
// coexistir en la misma fila. Ver "Semántica derivada" en spec-035 para el
// estado calculado (planned | executed | settled).
@Entity('expenses')
@Index('UQ_expenses_debt_installment', ['debt', 'installmentNumber'], {
  unique: true,
  where: '"debtId" IS NOT NULL',
})
@Index('UQ_expenses_goal_contribution', ['savingsGoal', 'installmentNumber'], {
  unique: true,
  where: '"savingsGoalId" IS NOT NULL AND "installmentNumber" IS NOT NULL',
})
@Index('IDX_expenses_savingsGoalId', ['savingsGoal'])
@Index('IDX_expenses_budgetId', ['budget'])
@Index('IDX_expenses_vehicleId', ['vehicle'])
@Check(
  'CHK_expenses_has_amount',
  '"amount" IS NOT NULL OR "plannedAmount" IS NOT NULL',
)
@Check(
  'CHK_expenses_amount_date_together',
  '("amount" IS NULL) = ("date" IS NULL)',
)
@Check(
  'CHK_expenses_savings_movement',
  `("type" = 'ahorro') = ("savingsMovement" IS NOT NULL)`,
)
@Check(
  'CHK_expenses_savings_goal_type',
  `"savingsGoalId" IS NULL OR "type" = 'ahorro'`,
)
export class Expense {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255 })
  description: string;

  // Monto real ya ejecutado. Nullable: un gasto solo planeado no lo tiene.
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true })
  amount: number | null;

  // Fecha real de ejecución. Nullable en conjunto con `amount` (siempre
  // van juntos — ver CHK_expenses_amount_date_together).
  @Column({ type: 'date', nullable: true })
  date: string | null;

  // spec-038: fecha en la que se PLANEA pagar el gasto. Independiente de
  // `date` (ejecución real) y fuera de los CHECK: puede existir sin amount.
  @Column({ type: 'date', nullable: true })
  paymentDate: string | null;

  // Monto planeado del presupuesto. Nullable: un gasto ejecutado sin plan
  // previo no lo tiene.
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true })
  plannedAmount: number | null;

  @Column({ type: 'enum', enum: ExpenseType })
  type: ExpenseType;

  // Presupuesto al que pertenece. Nullable: un gasto suelto (sin
  // presupuesto para su mes) se ubica por `date` — ver spec-035, decisión 3.
  @ManyToOne(() => Budget, (budget) => budget.expenses, {
    nullable: true,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'budgetId' })
  budget: Budget | null;

  @ManyToOne(() => CreditCard, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'creditCardId' })
  creditCard: CreditCard | null;

  // Heredados de BudgetItem (spec-026): presentes cuando el gasto es una
  // cuota de deuda materializada automáticamente.
  @ManyToOne(() => Debt, { nullable: true, onDelete: 'CASCADE' })
  debt: Debt | null;

  @Column({ type: 'int', nullable: true })
  installmentNumber: number | null;

  // spec-039: aporte (aumenta ahorros) o retiro (sale de ahorros). Solo para
  // type = ahorro; null en el resto (CHK_expenses_savings_movement).
  @Column({
    type: 'enum',
    enum: SavingsMovement,
    nullable: true,
  })
  savingsMovement: SavingsMovement | null;

  // spec-039: meta de ahorro a la que pertenece el movimiento. Un aporte
  // materializado lleva además `installmentNumber` (T1).
  @ManyToOne(() => SavingsGoal, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'savingsGoalId' })
  savingsGoal: SavingsGoal | null;

  // spec-041: vehículo al que se atribuye el gasto (seguro, SOAT, tanqueos…).
  @ManyToOne(() => Vehicle, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'vehicleId' })
  vehicle?: Vehicle | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  // No persistido — calculado por ExpensesService al serializar la
  // respuesta (ver "Semántica derivada" en spec-035). Sin @Column: TypeORM
  // lo ignora para persistencia, solo vive en memoria.
  executionStatus?: 'planned' | 'executed' | 'settled';

  // No persistido (spec-041): lo calcula `GET /budgets/:id`.
  generatedByVehicle?: boolean;
}
