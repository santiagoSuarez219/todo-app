import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { Budget } from './entities/budget.entity';
import { Income } from './entities/income.entity';
import { Expense } from './entities/expense.entity';
import { Vehicle } from '../vehicles/entities/vehicle.entity';
import { VehicleTrip } from '../vehicles/entities/vehicle-trip.entity';
import { VehicleRefuel } from '../vehicles/entities/vehicle-refuel.entity';
import { VehicleMaintenanceRecord } from '../vehicles/entities/vehicle-maintenance-record.entity';
import { CreateBudgetDto } from './dto/create-budget.dto';
import { UpdateBudgetDto } from './dto/update-budget.dto';
import { DuplicateBudgetDto } from './dto/duplicate-budget.dto';
import { PaginationDto } from '../common/dto/pagination.dto';
import { ExpenseType } from '../common/enums/expense-type.enum';
import { SavingsMovement } from '../common/enums/savings-movement.enum';
import { ExpensesService } from './expenses.service';
import { withExecutionStatus } from './expense-execution-status.util';
import { sortBudgetExpenses } from './budget-expense-order.util';
import { insertBudgetIfMissing } from './budget-calendar.util';

// spec-035: reemplaza a BudgetTypeSummary (que sumaba plannedAmount de
// BudgetItem y amount de Expense en el mismo acumulador — la causa del
// doble conteo). Ahora planeado y ejecutado se reportan por separado.
export interface TypeBreakdown {
  type: ExpenseType;
  planned: number;
  executed: number;
  variance: number;
  plannedPct: number;
  executedPct: number;
}

// spec-039: retiros de ahorros del mes. Quedan fuera de los totales y de
// `byType` (esa plata ya se contó al aportar) y se reportan aparte.
export interface SavingsWithdrawals {
  planned: number;
  executed: number;
  pending: number;
  count: number;
}

// spec-038: presupuesto vecino (anterior/siguiente en orden cronológico).
export interface BudgetNeighbor {
  id: string;
  name: string;
  month: number;
  year: number;
}

export interface BudgetDetail extends Budget {
  previousBudget: BudgetNeighbor | null;
  nextBudget: BudgetNeighbor | null;
  totalIncome: number;
  incomes: Income[];
  plannedTotal: number;
  executedTotal: number;
  variance: number;
  byType: TypeBreakdown[];
  savingsWithdrawals: SavingsWithdrawals;
}

export interface BudgetListItem extends Budget {
  plannedTotal: number;
}

export interface CardTotal {
  creditCardId: string;
  name: string;
  planned: number;
  executed: number;
}

export interface MonthlySummary {
  year: number;
  month: number;
  budgetId: string | null;
  totalIncome: number;
  plannedTotal: number;
  executedTotal: number;
  variance: number;
  pendingPlannedTotal: number;
  unplannedTotal: number;
  byType: TypeBreakdown[];
  cardTotals: CardTotal[];
  savingsWithdrawals: SavingsWithdrawals;
}

export interface DuplicateBudgetResult {
  budget: BudgetDetail;
  plannedExpensesCopied: number;
  incomesCopied: number;
}

export interface RemoveBudgetResult {
  executedExpensesRemoved: number;
  executedTotalRemoved: number;
}

@Injectable()
export class BudgetsService {
  constructor(
    @InjectRepository(Budget)
    private readonly budgetsRepository: Repository<Budget>,
    @InjectRepository(Income)
    private readonly incomesRepository: Repository<Income>,
    @InjectRepository(Expense)
    private readonly expensesRepository: Repository<Expense>,
    private readonly expensesService: ExpensesService,
    private readonly dataSource: DataSource,
  ) {}

  async create(dto: CreateBudgetDto): Promise<Budget> {
    // spec-040 (T4): el mes puede estar ocupado por un presupuesto auto-creado.
    const existing = await this.budgetsRepository.findOneBy({
      month: dto.month,
      year: dto.year,
    });
    if (existing) {
      throw new ConflictException(
        `Budget already exists for month ${dto.month}/${dto.year}`,
      );
    }
    const budget = this.budgetsRepository.create({
      name: dto.name,
      month: dto.month,
      year: dto.year,
    });
    const savedBudget = await this.budgetsRepository.save(budget);
    savedBudget.expenses = [];
    return savedBudget;
  }

  async findAll(
    { page = 1, limit = 20 }: PaginationDto,
    year?: number,
    month?: number,
  ): Promise<BudgetListItem[]> {
    const qb = this.budgetsRepository
      .createQueryBuilder('budget')
      .leftJoinAndSelect('budget.expenses', 'expenses')
      .leftJoinAndSelect('expenses.debt', 'expensesDebt')
      // spec-039: la UI cuenta los aportes de meta al advertir el borrado.
      .leftJoin('expenses.savingsGoal', 'expensesGoal')
      .addSelect(['expensesGoal.id', 'expensesGoal.name'])
      .orderBy('budget.year', 'DESC')
      .addOrderBy('budget.month', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    if (year) qb.andWhere('budget.year = :year', { year });
    if (month) qb.andWhere('budget.month = :month', { month });

    const budgets = await qb.getMany();
    return budgets.map((budget) => ({
      ...budget,
      expenses: (budget.expenses ?? []).map((e) => withExecutionStatus(e)),
      plannedTotal: this.sumPlanned(budget.expenses ?? []),
    }));
  }

  async findOne(id: string): Promise<BudgetDetail> {
    const budget = await this.budgetsRepository
      .createQueryBuilder('budget')
      .leftJoinAndSelect('budget.expenses', 'expenses')
      .leftJoinAndSelect('expenses.debt', 'expensesDebt')
      .leftJoinAndSelect('expenses.creditCard', 'expensesCreditCard')
      .leftJoin('expenses.savingsGoal', 'expensesGoal')
      .addSelect(['expensesGoal.id', 'expensesGoal.name'])
      .leftJoinAndSelect('expenses.vehicle', 'expensesVehicle')
      .where('budget.id = :id', { id })
      .getOne();

    if (!budget) throw new NotFoundException(`Budget ${id} not found`);

    // spec-040: los ingresos del mes viajan con el detalle (se asocian por fecha).
    const incomes = await this.incomesRepository
      .createQueryBuilder('income')
      .where('EXTRACT(month FROM income.date) = :month', {
        month: budget.month,
      })
      .andWhere('EXTRACT(year FROM income.date) = :year', { year: budget.year })
      .orderBy('income.date', 'ASC')
      .addOrderBy('income.createdAt', 'ASC')
      .getMany();
    // Suma en centavos para no arrastrar error de coma flotante.
    const totalIncome =
      incomes.reduce((sum, i) => sum + Math.round(Number(i.amount) * 100), 0) /
      100;

    const expenses = sortBudgetExpenses(
      (budget.expenses ?? []).map((e) => {
        // spec-041: del vehículo solo viaja `{ id, name }`.
        if (e.vehicle) {
          e.vehicle = { id: e.vehicle.id, name: e.vehicle.name } as Vehicle;
        }
        return withExecutionStatus(e);
      }),
    );
    await this.markGeneratedByVehicle(expenses);
    const plannedTotal = this.sumPlanned(expenses);
    const executedTotal = this.sumExecuted(expenses);
    const byType = this.computeTypeBreakdown(expenses, totalIncome);
    const { previousBudget, nextBudget } = await this.findNeighbors(
      budget.year,
      budget.month,
    );

    return {
      ...budget,
      expenses,
      previousBudget,
      nextBudget,
      totalIncome,
      incomes,
      plannedTotal,
      executedTotal,
      variance: plannedTotal - executedTotal,
      byType,
      savingsWithdrawals: this.computeSavingsWithdrawals(expenses),
    };
  }

  // spec-041: la UI bloquea el vehículo de los gastos que generó un tanqueo,
  // un mantenimiento o los peajes de un trayecto.
  private async markGeneratedByVehicle(expenses: Expense[]): Promise<void> {
    const ids = expenses.filter((e) => e.vehicle).map((e) => e.id);
    if (ids.length === 0) return;
    const { manager } = this.dataSource;
    const [refuels, records, trips] = await Promise.all([
      manager.findBy(VehicleRefuel, { expenseId: In(ids) }),
      manager.findBy(VehicleMaintenanceRecord, { expenseId: In(ids) }),
      manager.findBy(VehicleTrip, { extrasExpenseId: In(ids) }),
    ]);
    const generated = new Set([
      ...refuels.map((r) => r.expenseId),
      ...records.map((r) => r.expenseId),
      ...trips.map((t) => t.extrasExpenseId),
    ]);
    for (const expense of expenses) {
      if (generated.has(expense.id)) expense.generatedByVehicle = true;
    }
  }

  // spec-038: vecinos por (year, month), saltando meses sin presupuesto.
  // Apoyado en UQ_budgets_month_year; dos consultas con LIMIT 1.
  private async findNeighbors(
    year: number,
    month: number,
  ): Promise<{
    previousBudget: BudgetNeighbor | null;
    nextBudget: BudgetNeighbor | null;
  }> {
    const pick = (b: Budget | null): BudgetNeighbor | null =>
      b ? { id: b.id, name: b.name, month: b.month, year: b.year } : null;

    const [previous, next] = await Promise.all([
      this.budgetsRepository
        .createQueryBuilder('b')
        .where('b.year < :year OR (b.year = :year AND b.month < :month)', {
          year,
          month,
        })
        .orderBy('b.year', 'DESC')
        .addOrderBy('b.month', 'DESC')
        .limit(1)
        .getOne(),
      this.budgetsRepository
        .createQueryBuilder('b')
        .where('b.year > :year OR (b.year = :year AND b.month > :month)', {
          year,
          month,
        })
        .orderBy('b.year', 'ASC')
        .addOrderBy('b.month', 'ASC')
        .limit(1)
        .getOne(),
    ]);
    return { previousBudget: pick(previous), nextBudget: pick(next) };
  }

  // spec-039, D3: un retiro de ahorros no es gasto del mes.
  private isWithdrawal(expense: Expense): boolean {
    return expense.savingsMovement === SavingsMovement.RETIRO;
  }

  private computeSavingsWithdrawals(expenses: Expense[]): SavingsWithdrawals {
    const withdrawals = expenses.filter((e) => this.isWithdrawal(e));
    return {
      planned: withdrawals.reduce(
        (sum, e) =>
          sum + (e.plannedAmount != null ? Number(e.plannedAmount) : 0),
        0,
      ),
      executed: withdrawals.reduce(
        (sum, e) => sum + (e.amount != null ? Number(e.amount) : 0),
        0,
      ),
      pending: withdrawals
        .filter((e) => e.plannedAmount != null && e.amount == null)
        .reduce((sum, e) => sum + Number(e.plannedAmount), 0),
      count: withdrawals.length,
    };
  }

  private sumPlanned(allExpenses: Expense[]): number {
    const expenses = allExpenses.filter((e) => !this.isWithdrawal(e));
    return expenses.reduce(
      (sum, e) => sum + (e.plannedAmount != null ? Number(e.plannedAmount) : 0),
      0,
    );
  }

  private sumExecuted(allExpenses: Expense[]): number {
    const expenses = allExpenses.filter((e) => !this.isWithdrawal(e));
    return expenses.reduce(
      (sum, e) => sum + (e.amount != null ? Number(e.amount) : 0),
      0,
    );
  }

  private computeTypeBreakdown(
    expenses: Expense[],
    totalIncome: number,
  ): TypeBreakdown[] {
    const totals = new Map<
      ExpenseType,
      { planned: number; executed: number }
    >();

    for (const expense of expenses) {
      if (this.isWithdrawal(expense)) continue;
      const current = totals.get(expense.type) ?? { planned: 0, executed: 0 };
      if (expense.plannedAmount != null)
        current.planned += Number(expense.plannedAmount);
      if (expense.amount != null) current.executed += Number(expense.amount);
      totals.set(expense.type, current);
    }

    return Array.from(totals.entries()).map(
      ([type, { planned, executed }]) => ({
        type,
        planned,
        executed,
        variance: planned - executed,
        plannedPct:
          totalIncome > 0
            ? Math.round((planned / totalIncome) * 10000) / 100
            : 0,
        executedPct:
          totalIncome > 0
            ? Math.round((executed / totalIncome) * 10000) / 100
            : 0,
      }),
    );
  }

  private computeCardTotals(expenses: Expense[]): CardTotal[] {
    const totals = new Map<
      string,
      { name: string; planned: number; executed: number }
    >();

    for (const expense of expenses) {
      if (!expense.creditCard) continue;
      const current = totals.get(expense.creditCard.id) ?? {
        name: expense.creditCard.name,
        planned: 0,
        executed: 0,
      };
      if (expense.plannedAmount != null)
        current.planned += Number(expense.plannedAmount);
      if (expense.amount != null) current.executed += Number(expense.amount);
      totals.set(expense.creditCard.id, current);
    }

    return Array.from(totals.entries())
      .map(([creditCardId, { name, planned, executed }]) => ({
        creditCardId,
        name,
        planned,
        executed,
      }))
      .sort((a, b) => b.executed - a.executed);
  }

  async update(id: string, dto: UpdateBudgetDto): Promise<Budget> {
    const budget = await this.getBudgetOrThrow(id);
    const month = dto.month ?? budget.month;
    const year = dto.year ?? budget.year;
    if (month !== budget.month || year !== budget.year) {
      const occupant = await this.budgetsRepository.findOneBy({ month, year });
      if (occupant) {
        throw new ConflictException(
          `Budget already exists for month ${month}/${year}`,
        );
      }
    }
    Object.assign(budget, dto);
    return this.budgetsRepository.save(budget);
  }

  /**
   * spec-035, decisión 12: borrar un presupuesto borra sus gastos en
   * cascada (ON DELETE CASCADE en `expenses.budgetId`, ver migración
   * 1787100000000). Incluye gastos ya ejecutados — el conteo y monto se
   * devuelven para que la UI advierta antes de confirmar (Fase 8).
   */
  async remove(id: string): Promise<RemoveBudgetResult> {
    const budget = await this.getBudgetOrThrow(id);

    const stats = await this.expensesRepository
      .createQueryBuilder('expense')
      .select('COUNT(*)', 'count')
      .addSelect('COALESCE(SUM(expense.amount), 0)', 'total')
      .where('expense.budgetId = :id', { id })
      .andWhere('expense.amount IS NOT NULL')
      .getRawOne();

    await this.budgetsRepository.remove(budget);

    return {
      executedExpensesRemoved: Number(stats.count),
      executedTotalRemoved: Number(stats.total),
    };
  }

  private async getBudgetOrThrow(id: string): Promise<Budget> {
    const budget = await this.budgetsRepository.findOneBy({ id });
    if (!budget) throw new NotFoundException(`Budget ${id} not found`);
    return budget;
  }

  async getMonthlySummary(
    year: number,
    month: number,
  ): Promise<MonthlySummary> {
    const budget = await this.budgetsRepository.findOneBy({ year, month });

    const totalIncome = await this.incomesRepository
      .createQueryBuilder('income')
      .select('COALESCE(SUM(income.amount), 0)', 'total')
      .where('EXTRACT(month FROM income.date) = :month', { month })
      .andWhere('EXTRACT(year FROM income.date) = :year', { year })
      .getRawOne()
      .then((r) => Number(r.total));

    const qb = this.expensesRepository
      .createQueryBuilder('expense')
      .leftJoinAndSelect('expense.creditCard', 'creditCard');
    await this.expensesService.applyMonthScope(qb, year, month);
    const expenses = await qb.getMany();

    const plannedTotal = this.sumPlanned(expenses);
    const executedTotal = this.sumExecuted(expenses);
    const countable = expenses.filter((e) => !this.isWithdrawal(e));
    const pendingPlannedTotal = countable
      .filter((e) => e.plannedAmount != null && e.amount == null)
      .reduce((sum, e) => sum + Number(e.plannedAmount), 0);
    const unplannedTotal = countable
      .filter((e) => e.plannedAmount == null && e.amount != null)
      .reduce((sum, e) => sum + Number(e.amount), 0);

    return {
      year,
      month,
      budgetId: budget?.id ?? null,
      totalIncome,
      plannedTotal,
      executedTotal,
      variance: plannedTotal - executedTotal,
      pendingPlannedTotal,
      unplannedTotal,
      byType: this.computeTypeBreakdown(expenses, totalIncome),
      // spec-039, D11: los retiros pagados con tarjeta sí suman por tarjeta.
      cardTotals: this.computeCardTotals(expenses),
      savingsWithdrawals: this.computeSavingsWithdrawals(expenses),
    };
  }

  async duplicate(
    sourceId: string,
    dto: DuplicateBudgetDto,
  ): Promise<DuplicateBudgetResult> {
    const sourceBudget = await this.findOne(sourceId);
    // spec-040: como se copia dentro del destino existente, duplicar sobre el
    // propio mes duplicaría todo el plan.
    if (sourceBudget.month === dto.month && sourceBudget.year === dto.year) {
      throw new BadRequestException(
        'El mes destino debe ser distinto al del presupuesto de origen.',
      );
    }

    const { incomes } = sourceBudget;

    // spec-035, decisión 5: duplicar copia solo el plan. Se excluyen los
    // ítems de cuota de deuda (spec-026, decisión 9): ya están, o estarán,
    // materializados por la propia deuda en el mes destino.
    // spec-039: tampoco se copian los movimientos de metas de ahorro.
    const plannedExpenses = (sourceBudget.expenses ?? []).filter(
      (expense) =>
        expense.plannedAmount != null &&
        expense.debt == null &&
        expense.savingsGoal == null,
    );

    const result = await this.dataSource.transaction(async (manager) => {
      // spec-040, decisión 6: si el mes destino ya tiene presupuesto se copia
      // dentro de él, conservando su nombre y sus gastos. `ON CONFLICT` cubre
      // el que se auto-crea a la vez.
      const isNewBudget = await insertBudgetIfMissing(
        manager,
        dto.name ?? sourceBudget.name,
        dto.month,
        dto.year,
      );
      const savedBudget = await manager.findOneOrFail(Budget, {
        where: { month: dto.month, year: dto.year },
      });

      let copiedExpenses: Expense[] = [];
      if (plannedExpenses.length > 0) {
        const newExpenses = plannedExpenses.map((expense) =>
          manager.create(Expense, {
            description: expense.description,
            plannedAmount: expense.plannedAmount,
            paymentDate: expense.paymentDate
              ? this.shiftDate(
                  expense.paymentDate,
                  sourceBudget.month,
                  sourceBudget.year,
                  dto.month,
                  dto.year,
                )
              : null,
            type: expense.type,
            // spec-039: obligatorio por CHK_expenses_savings_movement.
            savingsMovement: expense.savingsMovement,
            creditCard: expense.creditCard
              ? { id: expense.creditCard.id }
              : null,
            vehicle: expense.vehicle ? { id: expense.vehicle.id } : null,
            amount: null,
            date: null,
            budget: savedBudget,
          }),
        );
        copiedExpenses = await manager.save(newExpenses);
      }

      let incomesCopied = 0;
      // Decisión 9: un presupuesto que ya existía conserva sus ingresos tal cual.
      if (isNewBudget && incomes.length > 0) {
        const newIncomes = incomes.map((income) =>
          manager.create(Income, {
            description: income.description,
            amount: income.amount,
            type: income.type,
            date: this.shiftDate(
              income.date,
              sourceBudget.month,
              sourceBudget.year,
              dto.month,
              dto.year,
            ),
          }),
        );
        await manager.save(newIncomes);
        incomesCopied = newIncomes.length;
      }

      return {
        budgetId: savedBudget.id,
        plannedExpensesCopied: copiedExpenses.length,
        incomesCopied,
      };
    });

    const { budgetId, ...counts } = result;
    return { budget: await this.findOne(budgetId), ...counts };
  }

  private shiftDate(
    date: string,
    sourceMonth: number,
    sourceYear: number,
    destMonth: number,
    destYear: number,
  ): string {
    const [year, month, day] = date.split('-').map(Number);
    const destLastDay = this.getLastDayOfMonth(destYear, destMonth);
    const shiftedDay = Math.min(day, destLastDay);
    return `${destYear}-${String(destMonth).padStart(2, '0')}-${String(shiftedDay).padStart(2, '0')}`;
  }

  private getLastDayOfMonth(year: number, month: number): number {
    return new Date(year, month, 0).getDate();
  }
}
