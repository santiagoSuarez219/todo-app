import { Injectable, NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Expense } from '../finances/entities/expense.entity';
import { CreditCard } from '../finances/entities/credit-card.entity';
import { findOrCreateBudgetForDate } from '../finances/budget-calendar.util';
import { ExpenseType } from '../common/enums/expense-type.enum';

export interface GeneratedExpenseInput {
  vehicleId: string;
  date: string;
  amount: number;
  description: string;
  expenseType?: ExpenseType;
  creditCardId?: string;
}

export type GeneratedExpenseChanges = Partial<
  Omit<GeneratedExpenseInput, 'vehicleId'>
>;

/**
 * Gastos que generan los registros del vehículo (spec-041, D6): el registro es
 * la fuente del consumo y el gasto la del dinero.
 */
@Injectable()
export class VehicleExpensesService {
  async create(
    manager: EntityManager,
    input: GeneratedExpenseInput,
  ): Promise<string> {
    const budget = await findOrCreateBudgetForDate(manager, input.date);
    const expense = await manager.save(
      manager.create(Expense, {
        description: input.description.slice(0, 255),
        amount: input.amount,
        date: input.date,
        type: input.expenseType ?? ExpenseType.BASICO,
        budget,
        creditCard: input.creditCardId
          ? await this.getCreditCardOrThrow(manager, input.creditCardId)
          : null,
        vehicle: { id: input.vehicleId },
      }),
    );
    return expense.id;
  }

  /** Propaga solo lo que cambió. No mueve el gasto de presupuesto (spec-040, T3). */
  async update(
    manager: EntityManager,
    expenseId: string | null,
    changes: GeneratedExpenseChanges,
  ): Promise<void> {
    if (!expenseId) return;
    const { creditCardId, expenseType, description, amount, date } = changes;
    const patch = {
      ...(description !== undefined && {
        description: description.slice(0, 255),
      }),
      ...(amount !== undefined && { amount }),
      ...(date !== undefined && { date }),
      ...(expenseType !== undefined && { type: expenseType }),
      ...(creditCardId !== undefined && {
        creditCard: await this.getCreditCardOrThrow(manager, creditCardId),
      }),
    };
    if (Object.keys(patch).length === 0) return;
    await manager.update(Expense, { id: expenseId }, patch);
  }

  async remove(
    manager: EntityManager,
    expenseId: string | null,
  ): Promise<void> {
    if (expenseId) await manager.delete(Expense, { id: expenseId });
  }

  private async getCreditCardOrThrow(
    manager: EntityManager,
    id: string,
  ): Promise<CreditCard> {
    const creditCard = await manager.findOneBy(CreditCard, { id });
    if (!creditCard) throw new NotFoundException(`CreditCard ${id} not found`);
    return creditCard;
  }
}
