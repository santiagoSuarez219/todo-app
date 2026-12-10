// spec-041: sub-recursos de un vehículo (misma forma REST para los cuatro).
import apiClient from '../../lib/api-client';
import type {
  CreateMaintenanceItemDto,
  CreateMaintenanceRecordDto,
  CreateRefuelDto,
  CreateTripDto,
  MaintenanceItem,
  MaintenanceRecord,
  UpdateMaintenanceItemDto,
  UpdateMaintenanceRecordDto,
  UpdateRefuelDto,
  UpdateTripDto,
  VehicleRecordsParams,
  VehicleRefuel,
  VehicleTrip,
} from '../../types';

function subResource<T, C, U>(segment: string) {
  const base = (vehicleId: string) => `/vehicles/${vehicleId}/${segment}`;
  return {
    async list(vehicleId: string, params?: VehicleRecordsParams): Promise<T[]> {
      const { data } = await apiClient.get<{ data: T[] }>(base(vehicleId), { params });
      return data.data;
    },
    async create(vehicleId: string, dto: C): Promise<T> {
      const { data } = await apiClient.post<{ data: T }>(base(vehicleId), dto);
      return data.data;
    },
    async update(vehicleId: string, id: string, dto: U): Promise<T> {
      const { data } = await apiClient.patch<{ data: T }>(`${base(vehicleId)}/${id}`, dto);
      return data.data;
    },
    async remove(vehicleId: string, id: string): Promise<void> {
      await apiClient.delete(`${base(vehicleId)}/${id}`);
    },
  };
}

export const tripsApi = subResource<VehicleTrip, CreateTripDto, UpdateTripDto>('trips');
export const refuelsApi = subResource<VehicleRefuel, CreateRefuelDto, UpdateRefuelDto>('refuels');
export const maintenanceItemsApi = subResource<MaintenanceItem, CreateMaintenanceItemDto, UpdateMaintenanceItemDto>(
  'maintenance-items',
);
export const maintenanceRecordsApi = subResource<MaintenanceRecord, CreateMaintenanceRecordDto, UpdateMaintenanceRecordDto>(
  'maintenance-records',
);
