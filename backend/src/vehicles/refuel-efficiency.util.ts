// spec-041 — Rendimiento real entre tanqueos llenos (función pura).
import { round } from './trip-cost.util';

export interface RefuelInput {
  id: string;
  odometer: number;
  gallons: number;
  isFullTank: boolean;
}

export interface EfficiencySegment {
  fromRefuelId: string;
  toRefuelId: string;
  km: number;
  gallons: number;
  kmPerGallon: number;
}

export interface RefuelEfficiencyResult {
  byRefuelId: Record<string, number | null>;
  segments: EfficiencySegment[];
  averageKmPerGallon: number | null;
}

/** Σkm / Σgal de los tramos; `null` sin tramos. */
export function averageEfficiency(
  segments: Pick<EfficiencySegment, 'km' | 'gallons'>[],
): number | null {
  const km = segments.reduce((sum, s) => sum + s.km, 0);
  const gallons = segments.reduce((sum, s) => sum + s.gallons, 0);
  return gallons > 0 ? round(km / gallons, 2) : null;
}

export function computeRefuelEfficiency(
  refuels: RefuelInput[],
): RefuelEfficiencyResult {
  const sorted = [...refuels].sort((a, b) => a.odometer - b.odometer);
  const byRefuelId: Record<string, number | null> = {};
  const segments: EfficiencySegment[] = [];
  let previousFull: RefuelInput | null = null;

  for (const refuel of sorted) {
    byRefuelId[refuel.id] = null;
    if (!refuel.isFullTank) continue;
    if (previousFull) {
      const from: RefuelInput = previousFull;
      const km = refuel.odometer - from.odometer;
      // Galones de todo lo cargado después de A y hasta B (incluye parciales).
      const gallons = round(
        sorted
          .filter(
            (r) => r.odometer > from.odometer && r.odometer <= refuel.odometer,
          )
          .reduce((sum, r) => sum + r.gallons, 0),
        3,
      );
      if (km > 0 && gallons > 0) {
        const kmPerGallon = round(km / gallons, 2);
        byRefuelId[refuel.id] = kmPerGallon;
        segments.push({
          fromRefuelId: from.id,
          toRefuelId: refuel.id,
          km,
          gallons,
          kmPerGallon,
        });
      }
    }
    previousFull = refuel;
  }

  return {
    byRefuelId,
    segments,
    averageKmPerGallon: averageEfficiency(segments),
  };
}
