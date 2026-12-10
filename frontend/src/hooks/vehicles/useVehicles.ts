import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createVehicle,
  deleteVehicle,
  estimateTrip,
  getVehicle,
  getVehicles,
  getVehicleSummaries,
  getVehicleSummary,
  updateVehicle,
} from '../../services/vehicles/vehicles.service';
import type { CreateVehicleDto, TripEstimateDto, UpdateVehicleDto } from '../../types';

// Todas las lecturas de vehículos cuelgan de ['vehicles']: precios, catálogo y
// registros alteran los derivados y la calculadora, así que se invalidan juntas.
export function useVehicles(includeInactive = false) {
  return useQuery({
    queryKey: ['vehicles', 'list', includeInactive],
    queryFn: () => getVehicles(includeInactive),
  });
}

export function useVehicle(id: string) {
  return useQuery({
    queryKey: ['vehicles', id],
    queryFn: () => getVehicle(id),
    enabled: !!id,
  });
}

export function useVehicleSummaries(year: number, month: number) {
  return useQuery({
    queryKey: ['vehicles', 'summaries', year, month],
    queryFn: () => getVehicleSummaries(year, month),
  });
}

export function useVehicleSummary(id: string, year: number, month: number) {
  return useQuery({
    queryKey: ['vehicles', id, 'summary', year, month],
    queryFn: () => getVehicleSummary(id, year, month),
  });
}

/** Calculadora: el POST no persiste, así que se trata como una lectura. */
export function useTripEstimate(id: string, input: TripEstimateDto | null) {
  return useQuery({
    queryKey: ['vehicles', id, 'estimate', input],
    queryFn: () => estimateTrip(id, input!),
    enabled: input !== null,
    placeholderData: keepPreviousData,
  });
}

export function useCreateVehicle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateVehicleDto) => createVehicle(dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['vehicles'] });
    },
  });
}

export function useUpdateVehicle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: UpdateVehicleDto }) => updateVehicle(id, dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['vehicles'] });
      // El nombre del vehículo viaja en los gastos (chip).
      qc.invalidateQueries({ queryKey: ['budgets'] });
      qc.invalidateQueries({ queryKey: ['expenses'] });
    },
  });
}

export function useDeleteVehicle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteVehicle(id),
    onSuccess: (_data, id) => {
      // El vehículo borrado no se vuelve a pedir (daría 404).
      qc.invalidateQueries({ queryKey: ['vehicles'], predicate: (q) => q.queryKey[1] !== id });
      qc.invalidateQueries({ queryKey: ['budgets'] });
      qc.invalidateQueries({ queryKey: ['expenses'] });
    },
  });
}
