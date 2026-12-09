import apiClient from '../../lib/api-client';
import type {
  SavingsGoal,
  SavingsGoalDetail,
  SavingsGoalMovement,
  SavingsGoalStatus,
  CreateSavingsGoalDto,
  UpdateSavingsGoalDto,
  PurchaseSavingsGoalDto,
  PurchaseSavingsGoalResult,
} from '../../types';

const num = (v: number | string | null): number | null => (v === null || v === undefined ? null : Number(v));

// Los decimales del backend pueden llegar como string: se normalizan aquí.
function normalizeGoal<T extends SavingsGoal>(g: T): T {
  return {
    ...g,
    targetAmount: Number(g.targetAmount),
    contributedAmount: Number(g.contributedAmount),
    withdrawnAmount: Number(g.withdrawnAmount),
    balance: Number(g.balance),
    projectedBalance: Number(g.projectedBalance),
    progressPct: Number(g.progressPct),
    nextContribution: g.nextContribution
      ? { ...g.nextContribution, plannedAmount: Number(g.nextContribution.plannedAmount) }
      : null,
  };
}

function normalizeMovement(m: SavingsGoalMovement): SavingsGoalMovement {
  return { ...m, plannedAmount: num(m.plannedAmount), amount: num(m.amount) };
}

function normalizeDetail(g: SavingsGoalDetail): SavingsGoalDetail {
  return { ...normalizeGoal(g), movements: (g.movements ?? []).map(normalizeMovement) };
}

export async function getSavingsGoals(status?: SavingsGoalStatus): Promise<SavingsGoal[]> {
  const { data } = await apiClient.get<{ data: SavingsGoal[] }>('/finances/savings/goals', {
    params: status ? { status } : undefined,
  });
  return data.data.map(normalizeGoal);
}

export async function getSavingsGoal(id: string): Promise<SavingsGoalDetail> {
  const { data } = await apiClient.get<{ data: SavingsGoalDetail }>(`/finances/savings/goals/${id}`);
  return normalizeDetail(data.data);
}

export async function createSavingsGoal(dto: CreateSavingsGoalDto): Promise<SavingsGoalDetail> {
  const { data } = await apiClient.post<{ data: SavingsGoalDetail }>('/finances/savings/goals', dto);
  return normalizeDetail(data.data);
}

export async function updateSavingsGoal(
  id: string,
  dto: UpdateSavingsGoalDto,
): Promise<SavingsGoalDetail> {
  const { data } = await apiClient.patch<{ data: SavingsGoalDetail }>(
    `/finances/savings/goals/${id}`,
    dto,
  );
  return normalizeDetail(data.data);
}

export async function deleteSavingsGoal(id: string): Promise<void> {
  await apiClient.delete(`/finances/savings/goals/${id}`);
}

export async function purchaseSavingsGoal(
  id: string,
  dto: PurchaseSavingsGoalDto,
): Promise<PurchaseSavingsGoalResult> {
  const { data } = await apiClient.post<{ data: PurchaseSavingsGoalResult }>(
    `/finances/savings/goals/${id}/purchase`,
    dto,
  );
  const r = data.data;
  return {
    ...r,
    goal: normalizeDetail(r.goal),
    fundAdjustment: Number(r.fundAdjustment),
    contributionsRemoved: Number(r.contributionsRemoved),
  };
}

export async function cancelSavingsGoal(id: string): Promise<SavingsGoalDetail> {
  const { data } = await apiClient.post<{ data: SavingsGoalDetail }>(
    `/finances/savings/goals/${id}/cancel`,
  );
  return normalizeDetail(data.data);
}
