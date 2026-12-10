import apiClient from '../../lib/api-client';
import type {
  CreateVehicleDto,
  TripEstimate,
  TripEstimateDto,
  UpdateVehicleDto,
  Vehicle,
  VehicleMonthlySummary,
} from '../../types';

export async function getVehicles(includeInactive = false): Promise<Vehicle[]> {
  const { data } = await apiClient.get<{ data: Vehicle[] }>('/vehicles', {
    params: includeInactive ? { includeInactive: true } : undefined,
  });
  return data.data;
}

export async function getVehicle(id: string): Promise<Vehicle> {
  const { data } = await apiClient.get<{ data: Vehicle }>(`/vehicles/${id}`);
  return data.data;
}

export async function createVehicle(dto: CreateVehicleDto): Promise<Vehicle> {
  const { data } = await apiClient.post<{ data: Vehicle }>('/vehicles', dto);
  return data.data;
}

export async function updateVehicle(id: string, dto: UpdateVehicleDto): Promise<Vehicle> {
  const { data } = await apiClient.patch<{ data: Vehicle }>(`/vehicles/${id}`, dto);
  return data.data;
}

export async function deleteVehicle(id: string): Promise<void> {
  await apiClient.delete(`/vehicles/${id}`);
}

export async function estimateTrip(id: string, dto: TripEstimateDto): Promise<TripEstimate> {
  const { data } = await apiClient.post<{ data: TripEstimate }>(`/vehicles/${id}/trip-estimate`, dto);
  return data.data;
}

export async function getVehicleSummaries(year: number, month: number): Promise<VehicleMonthlySummary[]> {
  const { data } = await apiClient.get<{ data: VehicleMonthlySummary[] }>('/vehicles/monthly-summary', {
    params: { year, month },
  });
  return data.data;
}

export async function getVehicleSummary(id: string, year: number, month: number): Promise<VehicleMonthlySummary> {
  const { data } = await apiClient.get<{ data: VehicleMonthlySummary }>(`/vehicles/${id}/monthly-summary`, {
    params: { year, month },
  });
  return data.data;
}
