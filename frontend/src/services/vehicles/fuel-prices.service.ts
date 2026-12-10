import apiClient from '../../lib/api-client';
import type { FuelPrice, FuelType, UpsertFuelPriceDto } from '../../types';

export async function getFuelPrices(): Promise<FuelPrice[]> {
  const { data } = await apiClient.get<{ data: FuelPrice[] }>('/fuel-prices');
  return data.data;
}

export async function upsertFuelPrice(fuelType: FuelType, dto: UpsertFuelPriceDto): Promise<FuelPrice> {
  const { data } = await apiClient.put<{ data: FuelPrice }>(`/fuel-prices/${fuelType}`, dto);
  return data.data;
}
