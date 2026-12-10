import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getSavingsGoals,
  getSavingsGoal,
  createSavingsGoal,
  updateSavingsGoal,
  deleteSavingsGoal,
  purchaseSavingsGoal,
  cancelSavingsGoal,
} from '../../services/finances/savings-goals.service';
import type {
  SavingsGoalStatus,
  CreateSavingsGoalDto,
  UpdateSavingsGoalDto,
  PurchaseSavingsGoalDto,
} from '../../types';

export function useSavingsGoals(status?: SavingsGoalStatus) {
  return useQuery({
    queryKey: ['savings', 'goals', status ?? 'all'],
    queryFn: () => getSavingsGoals(status),
  });
}

export function useSavingsGoal(id: string) {
  return useQuery({
    queryKey: ['savings', 'goals', id],
    queryFn: () => getSavingsGoal(id),
    enabled: !!id,
  });
}

// Toda mutation de metas toca aportes/retiros en presupuestos y gastos.
function invalidateGoalRelated(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ['savings'] });
  qc.invalidateQueries({ queryKey: ['budgets'] });
  qc.invalidateQueries({ queryKey: ['expenses'] });
}

export function useCreateSavingsGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateSavingsGoalDto) => createSavingsGoal(dto),
    onSuccess: () => invalidateGoalRelated(qc),
  });
}

export function useUpdateSavingsGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: UpdateSavingsGoalDto }) =>
      updateSavingsGoal(id, dto),
    onSuccess: () => invalidateGoalRelated(qc),
  });
}

export function useDeleteSavingsGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteSavingsGoal(id),
    onSuccess: () => invalidateGoalRelated(qc),
  });
}

export function usePurchaseSavingsGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: PurchaseSavingsGoalDto }) =>
      purchaseSavingsGoal(id, dto),
    onSuccess: () => {
      invalidateGoalRelated(qc);
      qc.invalidateQueries({ queryKey: ['purchases'] });
    },
  });
}

export function useCancelSavingsGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => cancelSavingsGoal(id),
    onSuccess: () => invalidateGoalRelated(qc),
  });
}
