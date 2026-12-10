import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  createIncome,
  updateIncome,
  deleteIncome,
} from '../../services/finances/incomes.service';
import type { CreateIncomeDto, UpdateIncomeDto } from '../../types';

// spec-040: los ingresos se leen del detalle del presupuesto, así que toda
// mutation invalida también ['budgets'].
function invalidateIncomeData(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: ['incomes'] });
  qc.invalidateQueries({ queryKey: ['budgets'] });
}

export function useCreateIncome() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateIncomeDto) => createIncome(dto),
    onSuccess: () => invalidateIncomeData(qc),
  });
}

export function useUpdateIncome() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: UpdateIncomeDto }) => updateIncome(id, dto),
    onSuccess: () => invalidateIncomeData(qc),
  });
}

export function useDeleteIncome() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteIncome(id),
    onSuccess: () => invalidateIncomeData(qc),
  });
}
