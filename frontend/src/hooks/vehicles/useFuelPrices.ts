import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getFuelPrices, upsertFuelPrice } from '../../services/vehicles/fuel-prices.service';
import type { FuelType, UpsertFuelPriceDto } from '../../types';

export function useFuelPrices() {
  return useQuery({ queryKey: ['fuel-prices'], queryFn: getFuelPrices });
}

export function useUpsertFuelPrice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ fuelType, dto }: { fuelType: FuelType; dto: UpsertFuelPriceDto }) =>
      upsertFuelPrice(fuelType, dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['fuel-prices'] });
      qc.invalidateQueries({ queryKey: ['vehicles'] });
    },
  });
}
