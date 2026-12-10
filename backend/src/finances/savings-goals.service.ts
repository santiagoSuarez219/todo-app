import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { SavingsGoal } from './entities/savings-goal.entity';
import { Expense } from './entities/expense.entity';
import { Purchase } from './entities/purchase.entity';
import { CreditCard } from './entities/credit-card.entity';
import { Budget } from './entities/budget.entity';
import { CreateSavingsGoalDto } from './dto/create-savings-goal.dto';
import { UpdateSavingsGoalDto } from './dto/update-savings-goal.dto';
import { PurchaseSavingsGoalDto } from './dto/purchase-savings-goal.dto';
import { ExpenseType } from '../common/enums/expense-type.enum';
import { SavingsMovement } from '../common/enums/savings-movement.enum';
import { SavingsGoalStatus } from '../common/enums/savings-goal-status.enum';
import { PurchaseStatus } from '../common/enums/purchase-status.enum';
import { findOrCreateBudget } from './budget-calendar.util';
import { isFutureMonth, monthIndex } from './debts.service';
import {
  buildContributionSchedule,
  computeGoalBalances,
  GoalBalances,
  redistributeFutureContributions,
  round2,
} from './savings-balance.util';
import { withExecutionStatus } from './expense-execution-status.util';

const CALENDAR_FIELDS = [
  'targetAmount',
  'totalMonths',
  'startMonth',
  'startYear',
] as const;

export interface NextContribution {
  number: number;
  month: number;
  year: number;
  plannedAmount: number;
}

export interface GoalMovementView {
  id: string;
  description: string;
  type: ExpenseType;
  savingsMovement: SavingsMovement;
  plannedAmount: number | null;
  amount: number | null;
  date: string | null;
  paymentDate: string | null;
  installmentNumber: number | null;
  executionStatus?: 'planned' | 'executed' | 'settled';
  budget: { id: string; name: string; month: number; year: number } | null;
}

export interface SavingsGoalView extends GoalBalances {
  id: string;
  name: string;
  targetAmount: number;
  totalMonths: number;
  startMonth: number;
  startYear: number;
  status: SavingsGoalStatus;
  purchaseId: string | null;
  purchase: { id: string; description: string; status: PurchaseStatus } | null;
  notes: string | null;
  completedAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  nextContribution: NextContribution | null;
}

export interface SavingsGoalDetail extends SavingsGoalView {
  movements: GoalMovementView[];
}

export interface PurchaseGoalResult {
  goal: SavingsGoalDetail;
  expenseId: string;
  contributionsRemoved: number;
  fundAdjustment: number;
}

/** Mes en curso o posterior (los aportes que compra/cancelación eliminan, D10). */
function isCurrentOrFutureMonth(year: number, month: number): boolean {
  const now = new Date();
  return (
    monthIndex(year, month) >= monthIndex(now.getFullYear(), now.getMonth() + 1)
  );
}

// spec-039: metas de ahorro. Sus aportes se materializan como `Expense`
// (type ahorro, savingsMovement aporte), igual que las cuotas de una deuda.
@Injectable()
export class SavingsGoalsService {
  constructor(
    @InjectRepository(SavingsGoal)
    private readonly goalsRepository: Repository<SavingsGoal>,
    @InjectRepository(Expense)
    private readonly expensesRepository: Repository<Expense>,
    @InjectRepository(Purchase)
    private readonly purchasesRepository: Repository<Purchase>,
    private readonly dataSource: DataSource,
  ) {}

  // ─── Lectura ───────────────────────────────────────────────────────────

  async findAll(status?: SavingsGoalStatus): Promise<SavingsGoalView[]> {
    const qb = this.goalsRepository
      .createQueryBuilder('goal')
      .leftJoinAndSelect('goal.purchase', 'purchase')
      .orderBy('goal.createdAt', 'DESC');
    if (status) qb.where('goal.status = :status', { status });
    const goals = await qb.getMany();
    if (goals.length === 0) return [];

    const movements = await this.expensesRepository
      .createQueryBuilder('expense')
      .leftJoinAndSelect('expense.budget', 'budget')
      .leftJoin('expense.savingsGoal', 'movementGoal')
      .addSelect('movementGoal.id')
      .where('expense.savingsGoalId IN (:...ids)', {
        ids: goals.map((g) => g.id),
      })
      .getMany();

    return goals.map((goal) =>
      this.serialize(
        goal,
        movements.filter((m) => m.savingsGoal?.id === goal.id),
      ),
    );
  }

  async findOne(id: string): Promise<SavingsGoalDetail> {
    const goal = await this.goalsRepository
      .createQueryBuilder('goal')
      .leftJoinAndSelect('goal.purchase', 'purchase')
      .where('goal.id = :id', { id })
      .getOne();
    if (!goal) throw new NotFoundException(`SavingsGoal ${id} not found`);

    const movements = await this.expensesRepository
      .createQueryBuilder('expense')
      .leftJoinAndSelect('expense.budget', 'budget')
      .where('expense.savingsGoalId = :id', { id })
      .getMany();

    const view = this.serialize(goal, movements);
    return { ...view, movements: this.sortMovements(movements) };
  }

  // ─── Escritura ─────────────────────────────────────────────────────────

  async create(dto: CreateSavingsGoalDto): Promise<SavingsGoalDetail> {
    const goalId = await this.dataSource.transaction(async (manager) => {
      if (dto.purchaseId) {
        const purchase = await manager.findOneBy(Purchase, {
          id: dto.purchaseId,
        });
        if (!purchase)
          throw new NotFoundException(`Purchase ${dto.purchaseId} not found`);
        if (purchase.status !== PurchaseStatus.PENDIENTE) {
          throw new BadRequestException(
            `Purchase ${dto.purchaseId} is not pending; only pending wishes can have a goal`,
          );
        }
        const activeGoal = await manager.findOneBy(SavingsGoal, {
          purchaseId: dto.purchaseId,
          status: SavingsGoalStatus.ACTIVE,
        });
        if (activeGoal) {
          throw new ConflictException(
            `Purchase ${dto.purchaseId} already has an active savings goal`,
          );
        }
      }

      const goal = manager.create(SavingsGoal, {
        name: dto.name,
        targetAmount: dto.targetAmount,
        totalMonths: dto.totalMonths,
        startMonth: dto.startMonth,
        startYear: dto.startYear,
        purchaseId: dto.purchaseId ?? null,
        notes: dto.notes ?? null,
        status: SavingsGoalStatus.ACTIVE,
      });
      const saved = await manager.save(goal);

      const schedule = buildContributionSchedule(
        dto.targetAmount,
        dto.totalMonths,
        dto.startMonth,
        dto.startYear,
      );
      for (const entry of schedule) {
        await this.createContribution(
          manager,
          saved,
          entry.installmentNumber,
          entry.year,
          entry.month,
          entry.amount,
        );
      }
      return saved.id;
    });

    return this.findOne(goalId);
  }

  async update(
    id: string,
    dto: UpdateSavingsGoalDto,
  ): Promise<SavingsGoalDetail> {
    const touchesCalendar = CALENDAR_FIELDS.some((k) => dto[k] !== undefined);

    await this.dataSource.transaction(async (manager) => {
      const goal = await manager.findOne(SavingsGoal, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!goal) throw new NotFoundException(`SavingsGoal ${id} not found`);
      if (touchesCalendar && goal.status !== SavingsGoalStatus.ACTIVE) {
        throw new BadRequestException(
          `SavingsGoal ${id} is not active; its calendar can no longer be edited`,
        );
      }

      const previousName = goal.name;
      const previousTotal = goal.totalMonths;
      for (const [key, value] of Object.entries(dto)) {
        if (value === null && key !== 'notes') {
          throw new BadRequestException(`${key} no puede ser null`);
        }
        if (value !== undefined)
          (goal as unknown as Record<string, unknown>)[key] = value;
      }
      const saved = await manager.save(goal);

      if (touchesCalendar) {
        await this.redistribute(manager, saved);
      }

      if (saved.name !== previousName || saved.totalMonths !== previousTotal) {
        const contributions = await this.findContributions(manager, id);
        for (const c of contributions) {
          c.description = this.contributionDescription(
            c.installmentNumber!,
            saved.totalMonths,
            saved.name,
          );
        }
        if (contributions.length) await manager.save(contributions);
      }
    });

    return this.findOne(id);
  }

  /**
   * D9: borra los aportes futuros y los recrea repartiendo lo que falta
   * (objetivo − aportes de meses ≤ actual) entre los meses futuros del
   * calendario nuevo. Lanza 400 si no quedan meses futuros.
   */
  private async redistribute(
    manager: EntityManager,
    goal: SavingsGoal,
  ): Promise<void> {
    const contributions = await this.findContributions(manager, goal.id);
    // Un aporte futuro ya ejecutado (pagado por adelantado) es plata real:
    // se conserva y cuenta como comprometido; solo se recrean los demás.
    const removable = contributions.filter(
      (c) => isFutureMonth(c.budget!.year, c.budget!.month) && c.amount == null,
    );
    const kept = contributions.filter((c) => !removable.includes(c));
    const keptMonths = new Set(
      kept.map((c) => monthIndex(c.budget!.year, c.budget!.month)),
    );

    const committed = kept.reduce(
      (sum, c) => sum + Number(c.amount ?? c.plannedAmount ?? 0),
      0,
    );
    const futureEntries = buildContributionSchedule(
      Number(goal.targetAmount),
      goal.totalMonths,
      goal.startMonth,
      goal.startYear,
    ).filter(
      (entry) =>
        isFutureMonth(entry.year, entry.month) &&
        !keptMonths.has(monthIndex(entry.year, entry.month)),
    );

    const amounts = redistributeFutureContributions(
      Number(goal.targetAmount),
      committed,
      futureEntries.length,
    );
    if (amounts.some((a) => a <= 0)) {
      throw new BadRequestException(
        'Los aportes ya comprometidos alcanzan o superan el objetivo de la meta',
      );
    }

    if (removable.length) await manager.remove(removable);

    // Se usan los números libres más bajos: así un aporte adelantado que se
    // conserva no empuja a los demás fuera de "k/N".
    const used = new Set(kept.map((c) => c.installmentNumber));
    let nextNumber = 1;
    for (let i = 0; i < futureEntries.length; i++) {
      while (used.has(nextNumber)) nextNumber++;
      used.add(nextNumber);
      await this.createContribution(
        manager,
        goal,
        nextNumber,
        futureEntries[i].year,
        futureEntries[i].month,
        amounts[i],
      );
    }
  }

  /**
   * Desasocia los aportes de meses ≤ actual y los retiros (su saldo pasa al
   * fondo) y elimina los aportes futuros sin ejecutar. Un aporte futuro ya
   * ejecutado se desasocia en vez de borrarse, para no perder plata real.
   */
  async remove(id: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const goal = await manager.findOne(SavingsGoal, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!goal) throw new NotFoundException(`SavingsGoal ${id} not found`);

      const movements = await manager
        .createQueryBuilder(Expense, 'expense')
        .leftJoinAndSelect('expense.budget', 'budget')
        .where('expense.savingsGoalId = :id', { id })
        .getMany();

      const toRemove = movements.filter(
        (m) =>
          m.installmentNumber != null &&
          m.amount == null &&
          m.budget != null &&
          isFutureMonth(m.budget.year, m.budget.month),
      );
      const toDetach = movements.filter((m) => !toRemove.includes(m));

      if (toRemove.length) await manager.remove(toRemove);
      for (const m of toDetach) {
        m.savingsGoal = null;
        m.installmentNumber = null;
      }
      if (toDetach.length) await manager.save(toDetach);

      await manager.remove(goal);
    });
  }

  /**
   * D7 + D10: registra la compra real como un único retiro ejecutado,
   * borra los aportes sin ejecutar del mes en curso en adelante, completa la
   * meta y pasa el deseo vinculado a `comprado`.
   */
  async purchase(
    id: string,
    dto: PurchaseSavingsGoalDto,
  ): Promise<PurchaseGoalResult> {
    const outcome = await this.dataSource.transaction(async (manager) => {
      const goal = await manager.findOne(SavingsGoal, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!goal) throw new NotFoundException(`SavingsGoal ${id} not found`);
      this.assertActive(goal);

      const creditCard = dto.creditCardId
        ? await manager.findOneBy(CreditCard, { id: dto.creditCardId })
        : null;
      if (dto.creditCardId && !creditCard) {
        throw new NotFoundException(`CreditCard ${dto.creditCardId} not found`);
      }

      const movements = await manager
        .createQueryBuilder(Expense, 'expense')
        .leftJoinAndSelect('expense.budget', 'budget')
        .where('expense.savingsGoalId = :id', { id })
        .getMany();

      const balanceBefore = computeGoalBalances(
        Number(goal.targetAmount),
        this.toBalanceMovements(movements),
      ).balance;

      const removable = this.unexecutedFromCurrentMonth(movements);
      if (removable.length) await manager.remove(removable);

      // Auto-vínculo por fecha (spec-035, decisión 4): sin crear presupuesto.
      const [year, month] = dto.date.split('-').map(Number);
      const budget = await manager.findOne(Budget, { where: { year, month } });

      const withdrawal = manager.create(Expense, {
        description: dto.description ?? `Compra: ${goal.name}`,
        amount: dto.amount,
        date: dto.date,
        plannedAmount: null,
        type: ExpenseType.AHORRO,
        savingsMovement: SavingsMovement.RETIRO,
        savingsGoal: goal,
        creditCard,
        budget: budget ?? null,
      });
      const savedWithdrawal = await manager.save(withdrawal);

      goal.status = SavingsGoalStatus.COMPLETED;
      goal.completedAt = new Date();
      await manager.save(goal);

      if (goal.purchaseId) {
        await manager.update(
          Purchase,
          { id: goal.purchaseId, status: PurchaseStatus.PENDIENTE },
          { status: PurchaseStatus.COMPRADO },
        );
      }

      return {
        expenseId: savedWithdrawal.id,
        contributionsRemoved: removable.length,
        fundAdjustment: round2(balanceBefore - Number(dto.amount)),
      };
    });

    return { goal: await this.findOne(id), ...outcome };
  }

  /** D10: borra los aportes sin ejecutar del mes en curso en adelante y cancela. */
  async cancel(id: string): Promise<SavingsGoalDetail> {
    await this.dataSource.transaction(async (manager) => {
      const goal = await manager.findOne(SavingsGoal, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!goal) throw new NotFoundException(`SavingsGoal ${id} not found`);
      this.assertActive(goal);

      const movements = await manager
        .createQueryBuilder(Expense, 'expense')
        .leftJoinAndSelect('expense.budget', 'budget')
        .where('expense.savingsGoalId = :id', { id })
        .getMany();
      const removable = this.unexecutedFromCurrentMonth(movements);
      if (removable.length) await manager.remove(removable);

      goal.status = SavingsGoalStatus.CANCELLED;
      goal.cancelledAt = new Date();
      await manager.save(goal);
    });

    return this.findOne(id);
  }

  // ─── Helpers privados ──────────────────────────────────────────────────

  private assertActive(goal: SavingsGoal): void {
    if (goal.status !== SavingsGoalStatus.ACTIVE) {
      throw new BadRequestException(
        `SavingsGoal ${goal.id} is not active (status: ${goal.status})`,
      );
    }
  }

  /** Aportes materializados, sin ejecutar, del mes en curso en adelante. */
  private unexecutedFromCurrentMonth(movements: Expense[]): Expense[] {
    return movements.filter(
      (m) =>
        m.savingsMovement === SavingsMovement.APORTE &&
        m.installmentNumber != null &&
        m.amount == null &&
        m.budget != null &&
        isCurrentOrFutureMonth(m.budget.year, m.budget.month),
    );
  }

  private async createContribution(
    manager: EntityManager,
    goal: SavingsGoal,
    installmentNumber: number,
    year: number,
    month: number,
    amount: number,
  ): Promise<void> {
    const budget = await findOrCreateBudget(manager, year, month);
    const expense = manager.create(Expense, {
      budget,
      description: this.contributionDescription(
        installmentNumber,
        goal.totalMonths,
        goal.name,
      ),
      plannedAmount: amount,
      amount: null,
      date: null,
      type: ExpenseType.AHORRO,
      savingsMovement: SavingsMovement.APORTE,
      savingsGoal: goal,
      installmentNumber,
    });
    await manager.save(expense);
  }

  private findContributions(
    manager: EntityManager,
    goalId: string,
  ): Promise<Expense[]> {
    return manager
      .createQueryBuilder(Expense, 'expense')
      .innerJoinAndSelect('expense.budget', 'budget')
      .where('expense.savingsGoalId = :goalId', { goalId })
      .andWhere('expense.installmentNumber IS NOT NULL')
      .getMany();
  }

  private contributionDescription(
    installmentNumber: number,
    totalMonths: number,
    name: string,
  ): string {
    return `Aporte ${installmentNumber}/${totalMonths} — ${name}`;
  }

  private toBalanceMovements(movements: Expense[]) {
    return movements
      .filter((m) => m.savingsMovement != null)
      .map((m) => ({
        savingsMovement: m.savingsMovement!,
        amount: m.amount != null ? Number(m.amount) : null,
        plannedAmount: m.plannedAmount != null ? Number(m.plannedAmount) : null,
      }));
  }

  private serialize(goal: SavingsGoal, movements: Expense[]): SavingsGoalView {
    const balances = computeGoalBalances(
      Number(goal.targetAmount),
      this.toBalanceMovements(movements),
    );

    const pending = movements
      .filter(
        (m) =>
          m.savingsMovement === SavingsMovement.APORTE &&
          m.installmentNumber != null &&
          m.amount == null &&
          m.budget != null,
      )
      .sort((a, b) => a.installmentNumber! - b.installmentNumber!)[0];

    return {
      id: goal.id,
      name: goal.name,
      targetAmount: Number(goal.targetAmount),
      totalMonths: goal.totalMonths,
      startMonth: goal.startMonth,
      startYear: goal.startYear,
      status: goal.status,
      purchaseId: goal.purchaseId ?? null,
      purchase: goal.purchase
        ? {
            id: goal.purchase.id,
            description: goal.purchase.description,
            status: goal.purchase.status,
          }
        : null,
      notes: goal.notes,
      completedAt: goal.completedAt,
      cancelledAt: goal.cancelledAt,
      createdAt: goal.createdAt,
      updatedAt: goal.updatedAt,
      ...balances,
      nextContribution: pending
        ? {
            number: pending.installmentNumber!,
            month: pending.budget!.month,
            year: pending.budget!.year,
            plannedAmount: Number(pending.plannedAmount ?? 0),
          }
        : null,
    };
  }

  private sortMovements(movements: Expense[]): GoalMovementView[] {
    return movements
      .map((m) => withExecutionStatus(m))
      .sort((a, b) => {
        const byNumber =
          (a.installmentNumber ?? Number.MAX_SAFE_INTEGER) -
          (b.installmentNumber ?? Number.MAX_SAFE_INTEGER);
        if (byNumber !== 0) return byNumber;
        return a.createdAt.getTime() - b.createdAt.getTime();
      })
      .map((m) => ({
        id: m.id,
        description: m.description,
        type: m.type,
        savingsMovement: m.savingsMovement!,
        plannedAmount: m.plannedAmount != null ? Number(m.plannedAmount) : null,
        amount: m.amount != null ? Number(m.amount) : null,
        date: m.date,
        paymentDate: m.paymentDate,
        installmentNumber: m.installmentNumber,
        executionStatus: m.executionStatus,
        budget: m.budget
          ? {
              id: m.budget.id,
              name: m.budget.name,
              month: m.budget.month,
              year: m.budget.year,
            }
          : null,
      }));
  }
}
