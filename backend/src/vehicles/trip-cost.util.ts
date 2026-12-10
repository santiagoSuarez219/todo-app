// spec-041 — Fórmula de costo de un trayecto (función pura).

export type SpeedBand = 'congested' | 'mixed' | 'free_flow' | 'unknown';

export type TripWarning =
  | 'NO_DURATION'
  | 'EMPTY_MAINTENANCE_CATALOG'
  | 'NO_FUEL_PRICE';

export interface MaintenanceCostItem {
  price: number;
  intervalKm: number;
  isActive?: boolean;
}

export interface TripCostInput {
  distanceKm: number;
  durationMinutes?: number | null;
  cityKmPerGallon: number;
  highwayKmPerGallon: number;
  congestionSpeedKmh: number;
  freeFlowSpeedKmh: number;
  fuelPricePerGallon?: number | null;
  maintenanceItems: MaintenanceCostItem[];
}

export interface TripCostResult {
  avgSpeedKmh: number | null;
  speedBand: SpeedBand;
  interpolationFactor: number;
  effectiveKmPerGallon: number;
  gallons: number;
  wearCostPerKm: number;
  fuelCost: number | null;
  wearCost: number;
  estimatedCost: number | null;
  costPerKm: number | null;
  warnings: TripWarning[];
}

export function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

const isActive = (item: MaintenanceCostItem) => item.isActive !== false;

/** Σ precio ÷ intervalo de los ítems activos, sin redondear. */
export function computeWearCostPerKm(items: MaintenanceCostItem[]): number {
  return items
    .filter(isActive)
    .reduce((sum, item) => sum + item.price / item.intervalKm, 0);
}

export function calculateTripCost(input: TripCostInput): TripCostResult {
  const { distanceKm, durationMinutes, fuelPricePerGallon } = input;
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
    throw new Error('distanceKm debe ser mayor que 0.');
  }

  const warnings: TripWarning[] = [];
  const speed =
    durationMinutes != null && durationMinutes > 0
      ? distanceKm / (durationMinutes / 60)
      : null;
  if (speed === null) warnings.push('NO_DURATION');

  // Sin duración se asume trancón (t = 0), el caso conservador.
  const factor =
    speed === null
      ? 0
      : Math.min(
          1,
          Math.max(
            0,
            (speed - input.congestionSpeedKmh) /
              (input.freeFlowSpeedKmh - input.congestionSpeedKmh),
          ),
        );
  const speedBand: SpeedBand =
    speed === null
      ? 'unknown'
      : factor === 0
        ? 'congested'
        : factor === 1
          ? 'free_flow'
          : 'mixed';

  const efficiency =
    input.cityKmPerGallon +
    factor * (input.highwayKmPerGallon - input.cityKmPerGallon);
  const gallons = distanceKm / efficiency;

  if (!input.maintenanceItems.some(isActive)) {
    warnings.push('EMPTY_MAINTENANCE_CATALOG');
  }
  const wearPerKm = computeWearCostPerKm(input.maintenanceItems);
  const wearCost = round(distanceKm * wearPerKm, 2);

  const fuelCost =
    fuelPricePerGallon == null ? null : round(gallons * fuelPricePerGallon, 2);
  if (fuelCost === null) warnings.push('NO_FUEL_PRICE');
  const estimatedCost =
    fuelCost === null ? null : round(fuelCost + wearCost, 2);

  return {
    avgSpeedKmh: speed === null ? null : round(speed, 2),
    speedBand,
    interpolationFactor: factor,
    effectiveKmPerGallon: round(efficiency, 4),
    gallons: round(gallons, 3),
    wearCostPerKm: round(wearPerKm, 4),
    fuelCost,
    wearCost,
    estimatedCost,
    costPerKm:
      estimatedCost === null ? null : round(estimatedCost / distanceKm, 2),
    warnings,
  };
}
