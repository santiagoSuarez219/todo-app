import apiClient from '../../lib/api-client';
import type {
  Expense,
  CreateExpenseDto,
  UpdateExpenseDto,
  DuplicateExpenseDto,
  PaginationParams,
  ExpenseType,
  SavingsMovement,
} from '../../types';

export interface GetExpensesFilters {
  year?: number;
  month?: number;
  search?: string;
  /** spec-035: gastos de un presupuesto puntual. */
  budgetId?: string;
  /** spec-035: solo planeados sin ejecutar (amount IS NULL). */
  planned?: boolean;
  /** spec-035: solo ejecutados (amount IS NOT NULL). */
  executed?: boolean;
  /** spec-039 */
  type?: ExpenseType;
  savingsMovement?: SavingsMovement;
  savingsGoalId?: string;
}

export type ExpensesExtraFilters = Pick<
  GetExpensesFilters,
  'budgetId' | 'planned' | 'executed' | 'type' | 'savingsMovement' | 'savingsGoalId'
>;

export async function getExpenses(
  params?: PaginationParams,
  year?: number,
  month?: number,
  search?: string,
  filters?: ExpensesExtraFilters,
): Promise<Expense[]> {
  const { data } = await apiClient.get<{ data: Expense[] }>('/finances/expenses', {
    params: {
      ...params,
      ...(year ? { year } : {}),
      ...(month ? { month } : {}),
      ...(search ? { search } : {}),
      ...(filters?.budgetId ? { budgetId: filters.budgetId } : {}),
      ...(filters?.planned ? { planned: true } : {}),
      ...(filters?.executed ? { executed: true } : {}),
      ...(filters?.type ? { type: filters.type } : {}),
      ...(filters?.savingsMovement ? { savingsMovement: filters.savingsMovement } : {}),
      ...(filters?.savingsGoalId ? { savingsGoalId: filters.savingsGoalId } : {}),
    },
  });
  return data.data;
}

export async function getExpense(id: string): Promise<Expense> {
  const { data } = await apiClient.get<{ data: Expense }>(`/finances/expenses/${id}`);
  return data.data;
}

export async function createExpense(dto: CreateExpenseDto): Promise<Expense> {
  const { data } = await apiClient.post<{ data: Expense }>('/finances/expenses', dto);
  return data.data;
}

export async function updateExpense(id: string, dto: UpdateExpenseDto): Promise<Expense> {
  const { data } = await apiClient.patch<{ data: Expense }>(`/finances/expenses/${id}`, dto);
  return data.data;
}

export async function deleteExpense(id: string): Promise<void> {
  await apiClient.delete(`/finances/expenses/${id}`);
}

export async function duplicateExpense(id: string, dto: DuplicateExpenseDto): Promise<Expense> {
  const { data } = await apiClient.post<{ data: Expense }>(`/finances/expenses/${id}/duplicate`, dto);
  return data.data;
}
