import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  maintenanceItemsApi,
  maintenanceRecordsApi,
  refuelsApi,
  tripsApi,
} from '../../services/vehicles/vehicle-records.service';
import type {
  CreateMaintenanceItemDto,
  CreateMaintenanceRecordDto,
  CreateRefuelDto,
  CreateTripDto,
  UpdateMaintenanceItemDto,
  UpdateMaintenanceRecordDto,
  UpdateRefuelDto,
  UpdateTripDto,
} from '../../types';

/** Trayectos (extras), tanqueos y mantenimientos crean o cambian gastos. */
function invalidateMoney(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: ['vehicles'] });
  qc.invalidateQueries({ queryKey: ['budgets'] });
  qc.invalidateQueries({ queryKey: ['expenses'] });
}

function useRecordList<T>(
  api: { list: (vehicleId: string, params: { year: number; month: number; limit: number }) => Promise<T[]> },
  key: string,
  vehicleId: string,
  year: number,
  month: number,
) {
  return useQuery({
    queryKey: ['vehicles', vehicleId, key, year, month],
    queryFn: () => api.list(vehicleId, { year, month, limit: 100 }),
  });
}

export const useTrips = (vehicleId: string, year: number, month: number) =>
  useRecordList(tripsApi, 'trips', vehicleId, year, month);
export const useRefuels = (vehicleId: string, year: number, month: number) =>
  useRecordList(refuelsApi, 'refuels', vehicleId, year, month);
export const useMaintenanceRecords = (vehicleId: string, year: number, month: number) =>
  useRecordList(maintenanceRecordsApi, 'maintenance-records', vehicleId, year, month);

export function useMaintenanceItems(vehicleId: string) {
  return useQuery({
    queryKey: ['vehicles', vehicleId, 'maintenance-items'],
    queryFn: () => maintenanceItemsApi.list(vehicleId),
  });
}

/** `save` crea (sin `id`) o actualiza; `remove` borra. */
export function useTripMutations(vehicleId: string) {
  const qc = useQueryClient();
  const onSuccess = () => invalidateMoney(qc);
  const create = useMutation({ mutationFn: (dto: CreateTripDto) => tripsApi.create(vehicleId, dto), onSuccess });
  const update = useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: UpdateTripDto }) => tripsApi.update(vehicleId, id, dto),
    onSuccess,
  });
  const remove = useMutation({ mutationFn: (id: string) => tripsApi.remove(vehicleId, id), onSuccess });
  return { create, update, remove };
}

export function useRefuelMutations(vehicleId: string) {
  const qc = useQueryClient();
  const onSuccess = () => {
    invalidateMoney(qc);
    qc.invalidateQueries({ queryKey: ['fuel-prices'] });
  };
  const create = useMutation({ mutationFn: (dto: CreateRefuelDto) => refuelsApi.create(vehicleId, dto), onSuccess });
  const update = useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: UpdateRefuelDto }) => refuelsApi.update(vehicleId, id, dto),
    onSuccess,
  });
  const remove = useMutation({ mutationFn: (id: string) => refuelsApi.remove(vehicleId, id), onSuccess });
  return { create, update, remove };
}

export function useMaintenanceRecordMutations(vehicleId: string) {
  const qc = useQueryClient();
  const onSuccess = () => invalidateMoney(qc);
  const create = useMutation({
    mutationFn: (dto: CreateMaintenanceRecordDto) => maintenanceRecordsApi.create(vehicleId, dto),
    onSuccess,
  });
  const update = useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: UpdateMaintenanceRecordDto }) =>
      maintenanceRecordsApi.update(vehicleId, id, dto),
    onSuccess,
  });
  const remove = useMutation({ mutationFn: (id: string) => maintenanceRecordsApi.remove(vehicleId, id), onSuccess });
  return { create, update, remove };
}

export function useMaintenanceItemMutations(vehicleId: string) {
  const qc = useQueryClient();
  const onSuccess = () => {
    qc.invalidateQueries({ queryKey: ['vehicles'] });
  };
  const create = useMutation({
    mutationFn: (dto: CreateMaintenanceItemDto) => maintenanceItemsApi.create(vehicleId, dto),
    onSuccess,
  });
  const update = useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: UpdateMaintenanceItemDto }) =>
      maintenanceItemsApi.update(vehicleId, id, dto),
    onSuccess,
  });
  const remove = useMutation({ mutationFn: (id: string) => maintenanceItemsApi.remove(vehicleId, id), onSuccess });
  return { create, update, remove };
}
