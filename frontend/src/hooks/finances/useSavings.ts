import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getSavingsSummary, updateSavingsFund } from '../../services/finances/savings.service';
import type { UpdateSavingsFundDto } from '../../types';

export function useSavingsSummary() {
  return useQuery({
    queryKey: ['savings', 'summary'],
    queryFn: getSavingsSummary,
  });
}

export function useUpdateSavingsFund() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: UpdateSavingsFundDto) => updateSavingsFund(dto),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['savings'] }),
  });
}
