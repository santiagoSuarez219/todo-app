import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { Expense } from './entities/expense.entity';
import { CreditCard } from './entities/credit-card.entity';
import { Budget } from './entities/budget.entity';
import { SavingsGoal } from './entities/savings-goal.entity';
import { Vehicle } from '../vehicles/entities/vehicle.entity';
import { VehicleTrip } from '../vehicles/entities/vehicle-trip.entity';
import { VehicleRefuel } from '../vehicles/entities/vehicle-refuel.entity';
import { VehicleMaintenanceRecord } from '../vehicles/entities/vehicle-maintenance-record.entity';
import { ExpenseType } from '../common/enums/expense-type.enum';
import { SavingsMovement } from '../common/enums/savings-movement.enum';
import { SavingsGoalStatus } from '../common/enums/savings-goal-status.enum';
import { CreateExpenseDto } from './dto/create-expense.dto';
import { UpdateExpenseDto } from './dto/update-expense.dto';
import { ExpensesQueryDto } from './dto/expenses-query.dto';
import { DuplicateExpenseDto } from './dto/duplicate-expense.dto';
import { withExecutionStatus } from './expense-execution-status.util';
import {
  findOrCreateBudget,
  findOrCreateBudgetForDate,
} from './budget-calendar.util';

@Injectable()
export class ExpensesService {
  constructor(
    @InjectRepository(Expense)
    private readonly expensesRepository: Repository<Expense>,
    @InjectRepository(CreditCard)
    private readonly creditCardsRepository: Repository<CreditCard>,
    @InjectRepository(Budget)
    private readonly budgetsRepository: Repository<Budget>,
  ) {}

  async create(dto: CreateExpenseDto): Promise<Expense> {
    this.assertConsistent(dto.plannedAmount, dto.amount, dto.date);
    if (!dto.date && !dto.budgetId) {
      throw new BadRequestException(
        'Un gasto debe pertenecer a un presupuesto: envía date o budgetId.',
      );
    }

    const expense = this.expensesRepository.create(dto);

    const savings = await this.resolveSavingsFieldsForCreate(dto);
    expense.savingsMovement = savings.savingsMovement;
    expense.savingsGoal = savings.savingsGoal;

    if (dto.creditCardId) {
      const creditCard = await this.creditCardsRepository.findOneBy({
        id: dto.creditCardId,
      });
      if (!creditCard)
        throw new NotFoundException(`CreditCard ${dto.creditCardId} not found`);
      expense.creditCard = creditCard;
    } else {
      expense.creditCard = null;
    }

    if (dto.budgetId) {
      expense.budget = await this.getBudgetOrThrow(dto.budgetId);
    }

    this.assertNoVehicleOnContribution(expense.savingsMovement, dto.vehicleId);
    expense.vehicle = dto.vehicleId
      ? await this.getVehicleOrThrow(dto.vehicleId)
      : null;

    // spec-040: sin budgetId, el gasto va al presupuesto del mes de `date`,
    // que se crea si no existe (en la misma transacción que el gasto).
    return this.expensesRepository.manager.transaction(async (manager) => {
      if (!dto.budgetId) {
        expense.budget = await findOrCreateBudgetForDate(manager, dto.date!);
      }
      return withExecutionStatus(await manager.save(expense));
    });
  }

  async findAll({
    page = 1,
    limit = 20,
    year,
    month,
    creditCardId,
    budgetId,
    planned,
    executed,
    search,
    type,
    savingsMovement,
    savingsGoalId,
    vehicleId,
  }: ExpensesQueryDto): Promise<Expense[]> {
    const qb = this.expensesRepository
      .createQueryBuilder('expense')
      .leftJoinAndSelect('expense.creditCard', 'creditCard')
      .leftJoinAndSelect('expense.budget', 'budget')
      .leftJoinAndSelect('expense.debt', 'debt')
      .leftJoinAndSelect('expense.savingsGoal', 'savingsGoal')
      .leftJoinAndSelect('expense.vehicle', 'vehicle')
      .orderBy('expense.date', 'DESC', 'NULLS LAST')
      .addOrderBy('expense.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    if (year && month) {
      await this.applyMonthScope(qb, year, month);
    }
    if (creditCardId)
      qb.andWhere('expense.creditCardId = :creditCardId', { creditCardId });
    if (budgetId) qb.andWhere('expense.budgetId = :budgetId', { budgetId });
    if (planned) qb.andWhere('expense.amount IS NULL');
    if (executed) qb.andWhere('expense.amount IS NOT NULL');
    if (type) qb.andWhere('expense.type = :type', { type });
    if (savingsMovement)
      qb.andWhere('expense.savingsMovement = :savingsMovement', {
        savingsMovement,
      });
    if (savingsGoalId)
      qb.andWhere('expense.savingsGoalId = :savingsGoalId', { savingsGoalId });
    if (vehicleId) qb.andWhere('expense.vehicleId = :vehicleId', { vehicleId });
    if (search)
      qb.andWhere('expense.description ILIKE :search', {
        search: `%${search.trim()}%`,
      });

    const expenses = await qb.getMany();
    return expenses.map((e) => this.slimRelations(withExecutionStatus(e)));
  }

  async findOne(id: string): Promise<Expense> {
    const expense = await this.expensesRepository
      .createQueryBuilder('expense')
      .leftJoinAndSelect('expense.creditCard', 'creditCard')
      .leftJoinAndSelect('expense.budget', 'budget')
      .leftJoinAndSelect('expense.debt', 'debt')
      .leftJoinAndSelect('expense.savingsGoal', 'savingsGoal')
      .leftJoinAndSelect('expense.vehicle', 'vehicle')
      .where('expense.id = :id', { id })
      .getOne();
    if (!expense) throw new NotFoundException(`Expense ${id} not found`);
    return this.slimRelations(withExecutionStatus(expense));
  }

  async update(id: string, dto: UpdateExpenseDto): Promise<Expense> {
    const expense = await this.findOne(id);

    const resultingPlanned =
      dto.plannedAmount !== undefined
        ? dto.plannedAmount
        : expense.plannedAmount;
    const resultingAmount =
      dto.amount !== undefined ? dto.amount : expense.amount;
    const resultingDate = dto.date !== undefined ? dto.date : expense.date;
    this.assertConsistent(
      resultingPlanned ?? undefined,
      resultingAmount ?? undefined,
      resultingDate ?? undefined,
    );

    const savings = await this.resolveSavingsFieldsForUpdate(expense, dto);
    expense.savingsMovement = savings.savingsMovement;
    expense.savingsGoal = savings.savingsGoal;

    if (dto.creditCardId !== undefined) {
      if (dto.creditCardId) {
        const creditCard = await this.creditCardsRepository.findOneBy({
          id: dto.creditCardId,
        });
        if (!creditCard)
          throw new NotFoundException(
            `CreditCard ${dto.creditCardId} not found`,
          );
        expense.creditCard = creditCard;
      } else {
        expense.creditCard = null;
      }
    }

    const currentVehicleId = expense.vehicle?.id ?? null;
    const vehicleId =
      dto.vehicleId !== undefined ? dto.vehicleId : currentVehicleId;
    this.assertNoVehicleOnContribution(savings.savingsMovement, vehicleId);
    if (vehicleId !== currentVehicleId) {
      await this.assertNotGeneratedByVehicle(id);
      expense.vehicle = vehicleId
        ? await this.getVehicleOrThrow(vehicleId)
        : null;
    }

    // spec-040 (T2, T3): un gasto nunca se queda sin presupuesto. Uno ya
    // asignado manda sobre la fecha; solo se auto-vincula el que no tenía.
    let linkDate: string | null = null;
    if (dto.budgetId === null) {
      throw new BadRequestException(
        'Un gasto no puede quedar sin presupuesto: budgetId no admite null.',
      );
    } else if (dto.budgetId) {
      expense.budget = await this.getBudgetOrThrow(dto.budgetId);
    } else if (!expense.budget && dto.date !== undefined) {
      if (!dto.date) {
        throw new BadRequestException(
          'Un gasto debe pertenecer a un presupuesto: envía date o budgetId.',
        );
      }
      linkDate = dto.date;
    }

    const {
      budgetId: _budgetId,
      creditCardId: _creditCardId,
      savingsMovement: _savingsMovement,
      savingsGoalId: _savingsGoalId,
      vehicleId: _vehicleId,
      ...rest
    } = dto;
    // spec-038: los campos redeclarados en el DTO (paymentDate) llegan como
    // `undefined` explícito cuando no se envían; copiarlos los borraría.
    Object.assign(
      expense,
      Object.fromEntries(
        Object.entries(rest).filter(([, v]) => v !== undefined),
      ),
    );
    return this.expensesRepository.manager.transaction(async (manager) => {
      if (linkDate) {
        expense.budget = await findOrCreateBudgetForDate(manager, linkDate);
      }
      return withExecutionStatus(await manager.save(expense));
    });
  }

  async remove(id: string): Promise<void> {
    const expense = await this.findOne(id);
    await this.expensesRepository.remove(expense);
  }

  async duplicate(
    sourceId: string,
    dto: DuplicateExpenseDto,
  ): Promise<Expense> {
    const sourceExpense = await this.findOne(sourceId);

    let destDate: string | null = null;
    if (sourceExpense.date) {
      const [, sourceMonth, ,] = sourceExpense.date.split('-').map(Number);
      destDate = this.shiftDate(
        sourceExpense.date,
        sourceMonth,
        dto.month,
        dto.year,
      );
    }

    // spec-038: paymentDate se desplaza al mes destino (día recortado).
    const destPaymentDate = sourceExpense.paymentDate
      ? this.shiftDate(
          sourceExpense.paymentDate,
          Number(sourceExpense.paymentDate.split('-')[1]),
          dto.month,
          dto.year,
        )
      : null;

    const newExpense = this.expensesRepository.create({
      description: sourceExpense.description,
      plannedAmount: sourceExpense.plannedAmount,
      paymentDate: destPaymentDate,
      amount: sourceExpense.amount,
      type: sourceExpense.type,
      // spec-039: conserva el movimiento (lo exige CHK_expenses_savings_movement);
      // la meta y installmentNumber NO se copian.
      savingsMovement: sourceExpense.savingsMovement,
      date: destDate,
      creditCard: sourceExpense.creditCard
        ? { id: sourceExpense.creditCard.id }
        : null,
      vehicle: sourceExpense.vehicle ? { id: sourceExpense.vehicle.id } : null,
    });

    // spec-040: la copia siempre queda en un presupuesto (creado si falta);
    // un origen solo planeado no tiene fecha y usa `dto.month`/`dto.year`.
    const savedExpense = await this.expensesRepository.manager.transaction(
      async (manager) => {
        newExpense.budget = destDate
          ? await findOrCreateBudgetForDate(manager, destDate)
          : await findOrCreateBudget(manager, dto.year, dto.month);
        return manager.save(newExpense);
      },
    );
    return this.findOne(savedExpense.id);
  }

  /**
   * spec-035: un gasto pertenece al mes de su presupuesto, no de su `date`
   * (decisión 3). Un gasto sin presupuesto se ubica por su `date`.
   * Compartido por findAll() y por los agregados de BudgetsService.
   */
  async applyMonthScope(
    qb: SelectQueryBuilder<Expense>,
    year: number,
    month: number,
  ): Promise<void> {
    const budget = await this.budgetsRepository.findOneBy({ month, year });
    if (budget) {
      qb.andWhere(
        '(expense.budgetId = :scopeBudgetId OR (expense.budgetId IS NULL AND EXTRACT(YEAR FROM expense.date) = :scopeYear AND EXTRACT(MONTH FROM expense.date) = :scopeMonth))',
        { scopeBudgetId: budget.id, scopeYear: year, scopeMonth: month },
      );
    } else {
      qb.andWhere(
        'expense.budgetId IS NULL AND EXTRACT(YEAR FROM expense.date) = :scopeYear AND EXTRACT(MONTH FROM expense.date) = :scopeMonth',
        { scopeYear: year, scopeMonth: month },
      );
    }
  }

  /**
   * spec-039: valida y resuelve `savingsMovement` + meta al crear.
   * Solo `type = ahorro` admite movimiento o meta; el movimiento por
   * defecto es `aporte`; la meta debe existir y estar activa.
   */
  private async resolveSavingsFieldsForCreate(dto: CreateExpenseDto): Promise<{
    savingsMovement: SavingsMovement | null;
    savingsGoal: SavingsGoal | null;
  }> {
    if (dto.type !== ExpenseType.AHORRO) {
      this.assertNoSavingsFields(dto.savingsMovement, dto.savingsGoalId);
      return { savingsMovement: null, savingsGoal: null };
    }
    return {
      savingsMovement: dto.savingsMovement ?? SavingsMovement.APORTE,
      savingsGoal: dto.savingsGoalId
        ? await this.getActiveGoalOrThrow(dto.savingsGoalId)
        : null,
    };
  }

  /**
   * spec-039: resuelve los campos de ahorro al editar. Un aporte
   * materializado (meta + installmentNumber) no puede cambiar `type`,
   * `savingsMovement` ni `savingsGoalId` (T3); reenviar los mismos valores
   * no falla. Si el tipo deja de ser `ahorro`, ambos campos se limpian.
   */
  private async resolveSavingsFieldsForUpdate(
    expense: Expense,
    dto: UpdateExpenseDto,
  ): Promise<{
    savingsMovement: SavingsMovement | null;
    savingsGoal: SavingsGoal | null;
  }> {
    const resultingType = dto.type ?? expense.type;
    const currentGoalId = expense.savingsGoal?.id ?? null;

    const isMaterialized =
      currentGoalId != null && expense.installmentNumber != null;
    if (isMaterialized) {
      const blocked =
        (dto.type !== undefined && dto.type !== expense.type) ||
        (dto.savingsMovement !== undefined &&
          dto.savingsMovement !== expense.savingsMovement) ||
        (dto.savingsGoalId !== undefined &&
          dto.savingsGoalId !== currentGoalId) ||
        (dto.budgetId !== undefined &&
          dto.budgetId !== (expense.budget?.id ?? null));
      if (blocked) {
        throw new BadRequestException(
          'Un aporte de meta no puede cambiar de tipo, de movimiento, de meta ni de presupuesto.',
        );
      }
    }

    if (resultingType !== ExpenseType.AHORRO) {
      // `savingsGoalId: null` es un no-op válido; cualquier otro valor no.
      this.assertNoSavingsFields(
        dto.savingsMovement,
        dto.savingsGoalId ?? undefined,
      );
      return { savingsMovement: null, savingsGoal: null };
    }

    const wasAhorro = expense.type === ExpenseType.AHORRO;
    const savingsMovement =
      dto.savingsMovement ??
      (wasAhorro
        ? (expense.savingsMovement ?? SavingsMovement.APORTE)
        : SavingsMovement.APORTE);

    let savingsGoal: SavingsGoal | null = wasAhorro
      ? expense.savingsGoal
      : null;
    if (dto.savingsGoalId !== undefined) {
      if (dto.savingsGoalId === null) {
        savingsGoal = null;
      } else if (dto.savingsGoalId !== currentGoalId) {
        savingsGoal = await this.getActiveGoalOrThrow(dto.savingsGoalId);
      }
    }
    return { savingsMovement, savingsGoal };
  }

  // spec-041: un aporte de ahorro no es un gasto del vehículo.
  private assertNoVehicleOnContribution(
    savingsMovement: SavingsMovement | null,
    vehicleId: string | null | undefined,
  ): void {
    if (savingsMovement === SavingsMovement.APORTE && vehicleId) {
      throw new BadRequestException(
        'Un aporte de ahorro no puede asociarse a un vehículo.',
      );
    }
  }

  private async getVehicleOrThrow(vehicleId: string): Promise<Vehicle> {
    const vehicle = await this.expensesRepository.manager.findOneBy(Vehicle, {
      id: vehicleId,
    });
    if (!vehicle) throw new NotFoundException(`Vehicle ${vehicleId} not found`);
    return { id: vehicle.id, name: vehicle.name } as Vehicle;
  }

  /**
   * spec-041: el gasto de un tanqueo, mantenimiento o peaje no cambia de
   * vehículo, o dejaría de contar en su resumen.
   */
  private async assertNotGeneratedByVehicle(expenseId: string): Promise<void> {
    const { manager } = this.expensesRepository;
    const generated = await Promise.all([
      manager.existsBy(VehicleRefuel, { expenseId }),
      manager.existsBy(VehicleMaintenanceRecord, { expenseId }),
      manager.existsBy(VehicleTrip, { extrasExpenseId: expenseId }),
    ]);
    if (generated.some(Boolean)) {
      throw new BadRequestException(
        'Este gasto lo generó un registro del vehículo: no se puede cambiar su vehículo.',
      );
    }
  }

  private assertNoSavingsFields(
    savingsMovement: SavingsMovement | undefined,
    savingsGoalId: string | undefined,
  ): void {
    if (savingsMovement !== undefined || savingsGoalId !== undefined) {
      throw new BadRequestException(
        'savingsMovement y savingsGoalId solo aplican a gastos de tipo ahorro.',
      );
    }
  }

  private async getActiveGoalOrThrow(goalId: string): Promise<SavingsGoal> {
    // El manager del repositorio evita sumar una dependencia al módulo de
    // gastos: solo se consulta cuando llega un savingsGoalId.
    const goal = await this.expensesRepository.manager.findOneBy(SavingsGoal, {
      id: goalId,
    });
    if (!goal) throw new NotFoundException(`SavingsGoal ${goalId} not found`);
    if (goal.status !== SavingsGoalStatus.ACTIVE) {
      throw new BadRequestException(
        `SavingsGoal ${goalId} is not active; only active goals accept movements`,
      );
    }
    return { id: goal.id, name: goal.name } as SavingsGoal;
  }

  /** La respuesta expone solo `{ id, name }` de la meta y del vehículo. */
  private slimRelations(expense: Expense): Expense {
    if (expense.savingsGoal) {
      expense.savingsGoal = {
        id: expense.savingsGoal.id,
        name: expense.savingsGoal.name,
      } as SavingsGoal;
    }
    if (expense.vehicle) {
      expense.vehicle = {
        id: expense.vehicle.id,
        name: expense.vehicle.name,
      } as Vehicle;
    }
    return expense;
  }

  private async getBudgetOrThrow(budgetId: string): Promise<Budget> {
    const budget = await this.budgetsRepository.findOneBy({ id: budgetId });
    if (!budget) throw new NotFoundException(`Budget ${budgetId} not found`);
    return budget;
  }

  /**
   * Replica en el servicio las dos invariantes protegidas por CHECK en la
   * base de datos (ver spec-035, "Semántica derivada"), para devolver un
   * 400 legible en vez de un error crudo de Postgres.
   */
  private assertConsistent(
    plannedAmount: number | undefined,
    amount: number | undefined,
    date: string | undefined,
  ): void {
    if (plannedAmount == null && amount == null) {
      throw new BadRequestException(
        'Un gasto debe tener al menos plannedAmount o (amount y date).',
      );
    }
    if ((amount == null) !== (date == null)) {
      throw new BadRequestException(
        'amount y date deben enviarse juntos: un gasto ejecutado siempre tiene fecha.',
      );
    }
  }

  private shiftDate(
    date: string,
    sourceMonth: number,
    destMonth: number,
    destYear: number,
  ): string {
    const [, , day] = date.split('-').map(Number);
    const destLastDay = this.getLastDayOfMonth(destYear, destMonth);
    const shiftedDay = Math.min(day, destLastDay);
    return `${destYear}-${String(destMonth).padStart(2, '0')}-${String(shiftedDay).padStart(2, '0')}`;
  }

  private getLastDayOfMonth(year: number, month: number): number {
    return new Date(year, month, 0).getDate();
  }
}
