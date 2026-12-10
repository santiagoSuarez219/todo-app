import apiClient from '../../lib/api-client';
import type { SavingsFund, SavingsSummary, UpdateSavingsFundDto } from '../../types';

// Los decimales del backend pueden llegar como string: se normalizan aquí.
function normalizeFund(f: SavingsFund): SavingsFund {
  return {
    ...f,
    initialBalance: Number(f.initialBalance),
    balance: Number(f.balance),
    projectedBalance: Number(f.projectedBalance),
  };
}

export async function getSavingsSummary(): Promise<SavingsSummary> {
  const { data } = await apiClient.get<{ data: SavingsSummary }>('/finances/savings/summary');
  const s = data.data;
  return {
    ...s,
    fund: normalizeFund(s.fund),
    earmarkedBalance: Number(s.earmarkedBalance),
    earmarkedProjectedBalance: Number(s.earmarkedProjectedBalance),
    totalBalance: Number(s.totalBalance),
    projectedTotalBalance: Number(s.projectedTotalBalance),
    activeGoalsCount: Number(s.activeGoalsCount),
  };
}

export async function updateSavingsFund(dto: UpdateSavingsFundDto): Promise<SavingsFund> {
  const { data } = await apiClient.patch<{ data: SavingsFund }>('/finances/savings/fund', dto);
  return normalizeFund(data.data);
}
