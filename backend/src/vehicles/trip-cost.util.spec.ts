// spec-041 — Función pura de costo de un trayecto (calculadora y trayectos).
//
// Redactado en modo test-first (@tester), ANTES de la implementación: este
// archivo está en rojo hasta que exista `trip-cost.util.ts`
// (falla con "Cannot find module './trip-cost.util'").
//
// Contrato asumido de `src/vehicles/trip-cost.util.ts` (guía para la
// implementación; pura: sin DB, sin fecha del sistema):
//
//   type TripWarning = 'NO_DURATION' | 'EMPTY_MAINTENANCE_CATALOG' | 'NO_FUEL_PRICE';
//   type SpeedBand = 'congested' | 'free_flow' | 'mixed' | 'unknown';
//
//   interface MaintenanceCostItem {
//     price: number;        // COP, >= 0
//     intervalKm: number;   // > 0
//     isActive?: boolean;   // default true; los inactivos se ignoran
//   }
//
//   interface TripCostInput {
//     distanceKm: number;                  // > 0
//     durationMinutes?: number | null;     // >= 0; 0 / null / undefined = sin duración
//     cityKmPerGallon: number;             // Ec (trancón), > 0
//     highwayKmPerGallon: number;          // Eh (fluido), > 0
//     congestionSpeedKmh: number;          // Vc
//     freeFlowSpeedKmh: number;            // Vf (> Vc)
//     fuelPricePerGallon?: number | null;  // P; null/undefined = sin precio
//     maintenanceItems: MaintenanceCostItem[]; // catálogo completo (la util filtra inactivos)
//   }
//
//   interface TripCostResult {
//     avgSpeedKmh: number | null;          // v = km / (min/60); null si no hay duración
//     speedBand: SpeedBand;                // congested (t=0, v conocida) | free_flow (t=1) | mixed | unknown (v null)
//     interpolationFactor: number;         // t en [0,1] (0 si v es null)
//     effectiveKmPerGallon: number;        // E = Ec + t·(Eh − Ec)
//     gallons: number;                     // km / E, redondeado a 3 decimales
//     wearCostPerKm: number;               // Σ precio_i / intervalo_i (activos), 4 decimales
//     fuelCost: number | null;             // galones(sin redondear) · P, 2 decimales; null sin precio
//     wearCost: number;                    // km · desgasteKm (sin redondear), 2 decimales
//     estimatedCost: number | null;        // fuelCost + wearCost, 2 decimales; null sin precio
//     costPerKm: number | null;            // estimatedCost / km; null sin precio
//     warnings: TripWarning[];             // sin duplicados, sin orden garantizado
//   }
//
//   calculateTripCost(input: TripCostInput): TripCostResult
//     - distanceKm <= 0 (o no finito) -> lanza `Error` (el servicio lo traduce a 400).
//     - NO calcula el override de precio: el servicio pasa el precio efectivo.
//     - Precisión completa en los pasos intermedios; el redondeo se aplica solo
//       al devolver (COP 2 decimales, galones 3, desgasteKm 4).
//
// Cobertura: AC-4, AC-5 y la tabla de casos borde de "Fórmula de costo".

import { calculateTripCost, TripCostInput } from './trip-cost.util';

const ACEITE = { price: 200000, intervalKm: 10000 }; // 20 COP/km
const LLANTAS = { price: 1600000, intervalKm: 40000 }; // 40 COP/km

function input(overrides: Partial<TripCostInput> = {}): TripCostInput {
  return {
    distanceKm: 30,
    durationMinutes: 60,
    cityKmPerGallon: 30,
    highwayKmPerGallon: 50,
    congestionSpeedKmh: 15,
    freeFlowSpeedKmh: 60,
    fuelPricePerGallon: 16000,
    maintenanceItems: [ACEITE, LLANTAS],
    ...overrides,
  };
}

describe('calculateTripCost (spec-041)', () => {
  describe('AC-4: ejemplo canónico (Ec 30, Eh 50, Vc 15, Vf 60, P 16.000, 30 km, 60 min)', () => {
    it('v = 30 -> t = 1/3, E = 36,667, galones 0,818', () => {
      const r = calculateTripCost(input());
      expect(r.avgSpeedKmh).toBeCloseTo(30, 6);
      expect(r.interpolationFactor).toBeCloseTo(1 / 3, 6);
      expect(r.effectiveKmPerGallon).toBeCloseTo(36.6667, 3);
      expect(r.gallons).toBe(0.818);
      expect(r.speedBand).toBe('mixed');
    });

    it('combustible 13.090,91 + desgaste 1.800 = 14.890,91', () => {
      const r = calculateTripCost(input());
      expect(r.wearCostPerKm).toBe(60);
      expect(r.fuelCost).toBe(13090.91);
      expect(r.wearCost).toBe(1800);
      expect(r.estimatedCost).toBe(14890.91);
      expect(r.costPerKm).toBeCloseTo(14890.91 / 30, 2);
    });

    it('sin advertencias cuando hay duración, precio y catálogo', () => {
      expect(calculateTripCost(input()).warnings).toEqual([]);
    });
  });

  describe('AC-5: velocidad y clamp', () => {
    it('v <= Vc usa Ec y banda congested (10 km en 60 min, v = 10)', () => {
      const r = calculateTripCost(input({ distanceKm: 10, durationMinutes: 60 }));
      expect(r.avgSpeedKmh).toBeCloseTo(10, 6);
      expect(r.interpolationFactor).toBe(0);
      expect(r.effectiveKmPerGallon).toBeCloseTo(30, 6);
      expect(r.speedBand).toBe('congested');
    });

    it('v == Vc exacto (15 km en 60 min) -> t = 0, congested', () => {
      const r = calculateTripCost(input({ distanceKm: 15, durationMinutes: 60 }));
      expect(r.interpolationFactor).toBe(0);
      expect(r.effectiveKmPerGallon).toBeCloseTo(30, 6);
      expect(r.speedBand).toBe('congested');
    });

    it('v >= Vf usa Eh y banda free_flow (100 km en 60 min, v = 100)', () => {
      const r = calculateTripCost(input({ distanceKm: 100, durationMinutes: 60 }));
      expect(r.interpolationFactor).toBe(1);
      expect(r.effectiveKmPerGallon).toBeCloseTo(50, 6);
      expect(r.speedBand).toBe('free_flow');
    });

    it('v == Vf exacto (60 km en 60 min) -> t = 1, free_flow', () => {
      const r = calculateTripCost(input({ distanceKm: 60, durationMinutes: 60 }));
      expect(r.interpolationFactor).toBe(1);
      expect(r.effectiveKmPerGallon).toBeCloseTo(50, 6);
      expect(r.speedBand).toBe('free_flow');
    });

    it('v intermedia interpola linealmente (37,5 km/h -> t = 0,5, E = 40)', () => {
      const r = calculateTripCost(input({ distanceKm: 37.5, durationMinutes: 60 }));
      expect(r.interpolationFactor).toBeCloseTo(0.5, 6);
      expect(r.effectiveKmPerGallon).toBeCloseTo(40, 6);
      expect(r.speedBand).toBe('mixed');
    });

    it('respeta umbrales personalizados (Vc 20, Vf 40, v = 30 -> t = 0,5)', () => {
      const r = calculateTripCost(
        input({
          congestionSpeedKmh: 20,
          freeFlowSpeedKmh: 40,
          distanceKm: 30,
          durationMinutes: 60,
        }),
      );
      expect(r.interpolationFactor).toBeCloseTo(0.5, 6);
      expect(r.effectiveKmPerGallon).toBeCloseTo(40, 6);
    });

    it('Ec = Eh: el rendimiento es constante sea cual sea la velocidad', () => {
      for (const [km, min] of [
        [5, 60],
        [30, 60],
        [120, 60],
      ]) {
        const r = calculateTripCost(
          input({
            cityKmPerGallon: 40,
            highwayKmPerGallon: 40,
            distanceKm: km,
            durationMinutes: min,
          }),
        );
        expect(r.effectiveKmPerGallon).toBeCloseTo(40, 6);
      }
    });
  });

  describe('AC-5: sin duración (min 0, null o ausente)', () => {
    it.each([
      ['min = 0', 0],
      ['min = null', null],
      ['min ausente', undefined],
    ])('%s -> Ec, NO_DURATION, speedBand unknown', (_label, minutes) => {
      const r = calculateTripCost(
        input({ durationMinutes: minutes as number | null | undefined }),
      );
      expect(r.avgSpeedKmh).toBeNull();
      expect(r.speedBand).toBe('unknown');
      expect(r.interpolationFactor).toBe(0);
      expect(r.effectiveKmPerGallon).toBeCloseTo(30, 6);
      expect(r.warnings).toContain('NO_DURATION');
      // el costo sí se calcula con el rendimiento de ciudad (conservador)
      expect(r.gallons).toBe(1);
      expect(r.fuelCost).toBe(16000);
    });
  });

  describe('AC-5: catálogo de mantenimiento', () => {
    it('catálogo vacío -> desgaste 0 + EMPTY_MAINTENANCE_CATALOG', () => {
      const r = calculateTripCost(input({ maintenanceItems: [] }));
      expect(r.wearCostPerKm).toBe(0);
      expect(r.wearCost).toBe(0);
      expect(r.warnings).toContain('EMPTY_MAINTENANCE_CATALOG');
      expect(r.estimatedCost).toBe(r.fuelCost);
    });

    it('catálogo con todos los ítems inactivos equivale a vacío', () => {
      const r = calculateTripCost(
        input({
          maintenanceItems: [
            { ...ACEITE, isActive: false },
            { ...LLANTAS, isActive: false },
          ],
        }),
      );
      expect(r.wearCostPerKm).toBe(0);
      expect(r.wearCost).toBe(0);
      expect(r.warnings).toContain('EMPTY_MAINTENANCE_CATALOG');
    });

    it('los ítems inactivos no suman al desgaste', () => {
      const r = calculateTripCost(
        input({ maintenanceItems: [ACEITE, { ...LLANTAS, isActive: false }] }),
      );
      expect(r.wearCostPerKm).toBe(20);
      expect(r.wearCost).toBe(600);
      expect(r.warnings).not.toContain('EMPTY_MAINTENANCE_CATALOG');
    });

    it('un ítem con isActive omitido cuenta como activo', () => {
      const r = calculateTripCost(input({ maintenanceItems: [ACEITE] }));
      expect(r.wearCostPerKm).toBe(20);
    });

    it('un ítem activo de precio 0 aporta 0 pero el catálogo no está vacío', () => {
      const r = calculateTripCost(
        input({ maintenanceItems: [{ price: 0, intervalKm: 5000 }] }),
      );
      expect(r.wearCostPerKm).toBe(0);
      expect(r.warnings).not.toContain('EMPTY_MAINTENANCE_CATALOG');
    });
  });

  describe('AC-5: sin precio de combustible', () => {
    it.each([
      ['null', null],
      ['undefined', undefined],
    ])('precio %s -> costos null, galones sí, NO_FUEL_PRICE', (_l, price) => {
      const r = calculateTripCost(
        input({ fuelPricePerGallon: price as number | null | undefined }),
      );
      expect(r.fuelCost).toBeNull();
      expect(r.estimatedCost).toBeNull();
      expect(r.costPerKm).toBeNull();
      expect(r.gallons).toBe(0.818);
      expect(r.wearCost).toBe(1800); // el desgaste sí se calcula
      expect(r.warnings).toContain('NO_FUEL_PRICE');
    });

    it('acumula varias advertencias a la vez (sin duración, sin precio, sin catálogo)', () => {
      const r = calculateTripCost(
        input({
          durationMinutes: null,
          fuelPricePerGallon: null,
          maintenanceItems: [],
        }),
      );
      expect([...r.warnings].sort()).toEqual(
        ['EMPTY_MAINTENANCE_CATALOG', 'NO_DURATION', 'NO_FUEL_PRICE'].sort(),
      );
    });

    it('el precio recibido es el que se usa (proporcional)', () => {
      const a = calculateTripCost(input({ fuelPricePerGallon: 10000 }));
      const b = calculateTripCost(input({ fuelPricePerGallon: 20000 }));
      expect(b.fuelCost! / a.fuelCost!).toBeCloseTo(2, 2);
      expect(b.wearCost).toBe(a.wearCost);
    });
  });

  describe('AC-5: km inválido', () => {
    it.each([0, -1, -0.5, NaN])('distanceKm = %p lanza error', (km) => {
      expect(() => calculateTripCost(input({ distanceKm: km }))).toThrow();
    });
  });

  describe('redondeos (precisión completa y redondeo solo al devolver)', () => {
    it('galones a 3 decimales, combustible calculado con galones SIN redondear', () => {
      // 10 km / 30 = 0,33333… gal; 0,33333… · 16.000 = 5.333,33 (con 0,333 daría 5.328)
      const r = calculateTripCost(input({ distanceKm: 10, durationMinutes: null }));
      expect(r.gallons).toBe(0.333);
      expect(r.fuelCost).toBe(5333.33);
    });

    it('desgaste por km a 4 decimales y costo de desgaste con el valor sin redondear', () => {
      // 100 / 3 = 33,3333… COP/km; en 10 km: 333,33 (con 33,3333 daría 333,33 también;
      // se distingue en 3 km: 100 exactos).
      const items = [{ price: 100, intervalKm: 3 }];
      const r10 = calculateTripCost(input({ distanceKm: 10, maintenanceItems: items }));
      expect(r10.wearCostPerKm).toBe(33.3333);
      expect(r10.wearCost).toBe(333.33);
      const r3 = calculateTripCost(input({ distanceKm: 3, maintenanceItems: items }));
      expect(r3.wearCost).toBe(100);
    });

    it('suma de varios ítems antes de redondear (1/3 + 1/3 + 1/3 = 1)', () => {
      const items = [
        { price: 100, intervalKm: 300 },
        { price: 100, intervalKm: 300 },
        { price: 100, intervalKm: 300 },
      ];
      const r = calculateTripCost(input({ maintenanceItems: items }));
      expect(r.wearCostPerKm).toBe(1);
    });

    it('estimatedCost = fuelCost + wearCost (a 2 decimales)', () => {
      const r = calculateTripCost(input({ distanceKm: 17.3, durationMinutes: 41 }));
      expect(r.estimatedCost).toBeCloseTo(r.fuelCost! + r.wearCost, 2);
      expect(Number.isInteger(Math.round(r.estimatedCost! * 100))).toBe(true);
    });

    it('trayecto de 0,5 km con distancia fraccionaria funciona', () => {
      const r = calculateTripCost(input({ distanceKm: 0.5, durationMinutes: null }));
      expect(r.gallons).toBe(0.017);
      expect(r.wearCost).toBe(30);
    });
  });
});
