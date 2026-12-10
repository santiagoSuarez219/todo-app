// spec-041 — Función pura de rendimiento real entre tanqueos llenos.
//
// Redactado en modo test-first (@tester), ANTES de la implementación: este
// archivo está en rojo hasta que exista `refuel-efficiency.util.ts`
// (falla con "Cannot find module './refuel-efficiency.util'").
//
// Contrato asumido de `src/vehicles/refuel-efficiency.util.ts` (pura):
//
//   interface RefuelInput {
//     id: string;
//     odometer: number;     // km, >= 0
//     gallons: number;      // > 0 (un 0 se trata como tramo inválido y se omite)
//     isFullTank: boolean;
//   }
//
//   interface EfficiencySegment {
//     fromRefuelId: string; // lleno previo A
//     toRefuelId: string;   // lleno B que cierra el tramo
//     km: number;           // B.odo − A.odo
//     gallons: number;      // Σ galones de r con A.odo < r.odo <= B.odo (incluye parciales y B)
//     kmPerGallon: number;  // km / gallons, redondeado a 2 decimales
//   }
//
//   interface RefuelEfficiencyResult {
//     byRefuelId: Record<string, number | null>; // realKmPerGallon por tanqueo (null si no cierra tramo)
//     segments: EfficiencySegment[];             // tramos cerrados, en orden de odómetro
//     averageKmPerGallon: number | null;         // Σkm / Σgal de los tramos; null sin tramos; 2 decimales
//   }
//
//   computeRefuelEfficiency(refuels: RefuelInput[]): RefuelEfficiencyResult
//     - La entrada puede venir en cualquier orden: la función ordena por odómetro.
//     - Toda clave de `byRefuelId` está presente (null cuando no aplica).
//     - No muta el arreglo de entrada.
//
// Cobertura: AC-11 y la sección "Rendimiento real".

import { computeRefuelEfficiency } from './refuel-efficiency.util';

const full = (id: string, odometer: number, gallons: number) => ({
  id,
  odometer,
  gallons,
  isFullTank: true,
});
const partial = (id: string, odometer: number, gallons: number) => ({
  id,
  odometer,
  gallons,
  isFullTank: false,
});

describe('computeRefuelEfficiency (spec-041)', () => {
  it('AC-11: L1 (10.000), parcial P (10.200, 3 gal), L2 (10.500, 7 gal) -> L2 = 50; L1 y P null', () => {
    const r = computeRefuelEfficiency([
      full('L1', 10000, 10),
      partial('P', 10200, 3),
      full('L2', 10500, 7),
    ]);
    expect(r.byRefuelId).toEqual({ L1: null, P: null, L2: 50 });
    expect(r.segments).toHaveLength(1);
    expect(r.segments[0]).toMatchObject({
      fromRefuelId: 'L1',
      toRefuelId: 'L2',
      km: 500,
      gallons: 10,
      kmPerGallon: 50,
    });
    expect(r.averageKmPerGallon).toBe(50);
  });

  it('el primer lleno no cierra tramo (un solo tanqueo)', () => {
    const r = computeRefuelEfficiency([full('A', 5000, 10)]);
    expect(r.byRefuelId).toEqual({ A: null });
    expect(r.segments).toEqual([]);
    expect(r.averageKmPerGallon).toBeNull();
  });

  it('lista vacía -> sin tramos y promedio null', () => {
    const r = computeRefuelEfficiency([]);
    expect(r.byRefuelId).toEqual({});
    expect(r.segments).toEqual([]);
    expect(r.averageKmPerGallon).toBeNull();
  });

  it('solo tanqueos parciales -> todo null', () => {
    const r = computeRefuelEfficiency([
      partial('P1', 1000, 4),
      partial('P2', 1200, 4),
    ]);
    expect(r.byRefuelId).toEqual({ P1: null, P2: null });
    expect(r.averageKmPerGallon).toBeNull();
  });

  it('dos llenos consecutivos sin parciales: km / galones de B', () => {
    const r = computeRefuelEfficiency([full('A', 1000, 8), full('B', 1300, 10)]);
    expect(r.byRefuelId.B).toBe(30);
    expect(r.byRefuelId.A).toBeNull();
  });

  it('varios parciales intermedios se acumulan en el tramo', () => {
    const r = computeRefuelEfficiency([
      full('A', 1000, 10),
      partial('P1', 1100, 2),
      partial('P2', 1200, 3),
      partial('P3', 1350, 1),
      full('B', 1500, 4),
    ]);
    // km = 500; gal = 2 + 3 + 1 + 4 = 10 -> 50
    expect(r.byRefuelId.B).toBe(50);
    expect(r.segments[0].gallons).toBe(10);
  });

  it('los galones del lleno A y los parciales previos a A no cuentan en el tramo', () => {
    const r = computeRefuelEfficiency([
      partial('P0', 800, 6),
      full('A', 1000, 20),
      full('B', 1300, 10),
    ]);
    expect(r.byRefuelId.B).toBe(30); // 300 km / 10 gal, sin 20 ni 6
    expect(r.byRefuelId.P0).toBeNull();
  });

  it('un parcial posterior al último lleno no entra en ningún tramo', () => {
    const r = computeRefuelEfficiency([
      full('A', 1000, 10),
      full('B', 1300, 10),
      partial('P', 1400, 5),
    ]);
    expect(r.byRefuelId).toEqual({ A: null, B: 30, P: null });
    expect(r.segments).toHaveLength(1);
  });

  it('tres llenos: dos tramos y promedio Σkm/Σgal (no el promedio de los cocientes)', () => {
    const r = computeRefuelEfficiency([
      full('L1', 1000, 10),
      full('L2', 1500, 10), // 500 km / 10 gal = 50
      full('L3', 2000, 20), // 500 km / 20 gal = 25
    ]);
    expect(r.byRefuelId).toEqual({ L1: null, L2: 50, L3: 25 });
    expect(r.segments).toHaveLength(2);
    // Σkm = 1000, Σgal = 30 -> 33,33 (el promedio de cocientes daría 37,5)
    expect(r.averageKmPerGallon).toBeCloseTo(33.33, 2);
  });

  it('km <= 0 se omite: dos llenos con el mismo odómetro no cierran tramo', () => {
    const r = computeRefuelEfficiency([full('A', 1000, 10), full('B', 1000, 10)]);
    expect(r.byRefuelId.B).toBeNull();
    expect(r.segments).toEqual([]);
    expect(r.averageKmPerGallon).toBeNull();
  });

  it('un tramo omitido no impide los siguientes ni entra en el promedio', () => {
    const r = computeRefuelEfficiency([
      full('A', 1000, 10),
      full('B', 1000, 10), // km = 0 -> omitido
      full('C', 1400, 10), // vs. B: 400 km / 10 gal
    ]);
    expect(r.byRefuelId.B).toBeNull();
    expect(r.byRefuelId.C).toBe(40);
    expect(r.averageKmPerGallon).toBe(40);
  });

  it('galones totales 0 en el tramo se omite (sin división por cero)', () => {
    const r = computeRefuelEfficiency([full('A', 1000, 10), full('B', 1300, 0)]);
    expect(r.byRefuelId.B).toBeNull();
    expect(r.segments).toEqual([]);
  });

  it('ordena por odómetro aunque la entrada venga desordenada', () => {
    const r = computeRefuelEfficiency([
      full('L2', 10500, 7),
      full('L1', 10000, 10),
      partial('P', 10200, 3),
    ]);
    expect(r.byRefuelId).toEqual({ L1: null, P: null, L2: 50 });
    expect(r.segments[0].fromRefuelId).toBe('L1');
    expect(r.segments[0].toRefuelId).toBe('L2');
  });

  it('los tramos salen en orden ascendente de odómetro', () => {
    const r = computeRefuelEfficiency([
      full('L3', 3000, 10),
      full('L1', 1000, 10),
      full('L2', 2000, 10),
    ]);
    expect(r.segments.map((s) => s.toRefuelId)).toEqual(['L2', 'L3']);
  });

  it('redondea el rendimiento a 2 decimales', () => {
    const r = computeRefuelEfficiency([full('A', 1000, 10), full('B', 1100, 3)]);
    expect(r.byRefuelId.B).toBe(33.33);
  });

  it('no muta el arreglo de entrada', () => {
    const data = [full('L2', 10500, 7), full('L1', 10000, 10)];
    const copy = JSON.parse(JSON.stringify(data));
    computeRefuelEfficiency(data);
    expect(data).toEqual(copy);
  });
});
