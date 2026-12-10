import { EntityManager } from 'typeorm';
import * as util from './budget-calendar.util';
import { Budget } from './entities/budget.entity';

/**
 * spec-040 (T5) — escrito en modo test-first: debe fallar (rojo) contra el
 * código actual.
 *
 * - `findOrCreateBudget` debe crear si no existe, reutilizar si existe y
 *   tolerar un conflicto concurrente (otro INSERT ganó la carrera) SIN lanzar:
 *   la implementación usa `INSERT … ON CONFLICT (month, year) DO NOTHING` y
 *   luego lee, nunca atrapa el 23505 (abortaría la transacción en Postgres).
 * - `findOrCreateBudgetForDate(manager, 'YYYY-MM-DD')` es nueva: resuelve mes y
 *   año partiendo el string, sin `new Date()` (una fecha 'YYYY-MM-01' no puede
 *   caer en el mes anterior por zona horaria).
 *
 * Como la forma exacta de escritura (QueryBuilder `.orIgnore()`, `query()`,
 * `upsert`, `insert`) es decisión de la implementación, el manager de prueba
 * es un fake con comportamiento de base: una tabla en memoria cuyo único
 * camino que lanza ante duplicado es `save()` (el 23505 de Postgres); todos
 * los caminos `ON CONFLICT DO NOTHING` ignoran el duplicado en silencio.
 */

// DEBT: función nueva de spec-040, aún no existe en el módulo.
// TODO: type this — función nueva de spec-040
const findOrCreateBudgetForDate = (util as any).findOrCreateBudgetForDate as (
  manager: EntityManager,
  date: string,
) => Promise<Budget>;

type Row = { id: string; name: string; month: number; year: number };

interface FakeManagerOptions {
  /** Filas que ya existen. */
  rows?: Row[];
  /**
   * Fila "concurrente": aparece en la tabla justo antes del primer intento de
   * escritura (simula otro request que ganó la carrera después del SELECT).
   */
  raceRow?: Row;
}

function buildFakeManager(options: FakeManagerOptions = {}) {
  const table: Row[] = [...(options.rows ?? [])];
  let raceRow = options.raceRow;
  let seq = 0;
  const writes = { count: 0 };

  const find = (month: number, year: number) =>
    table.find((r) => r.month === month && r.year === year) ?? null;

  /** Inserción "ON CONFLICT DO NOTHING": ignora el duplicado. */
  const insertIgnoringConflict = (values: Partial<Row>) => {
    writes.count++;
    if (raceRow) {
      table.push(raceRow);
      raceRow = undefined;
    }
    if (!find(values.month as number, values.year as number)) {
      table.push({
        id: `row-${++seq}`,
        name: values.name as string,
        month: values.month as number,
        year: values.year as number,
      });
    }
  };

  const pickValues = (params: unknown[]): Partial<Row> => {
    // Para `query('INSERT … VALUES ($1,$2,$3)', [name, month, year])` y
    // variantes: busca nombre (string) y dos enteros (month, year).
    const name = params.find((p) => typeof p === 'string') as string;
    const ints = params.filter((p) => typeof p === 'number') as number[];
    const year = ints.find((n) => n > 12) ?? ints[1];
    const month = ints.find((n) => n >= 1 && n <= 12) ?? ints[0];
    return { name, month, year };
  };

  const qb: any = {
    _values: {} as Partial<Row>,
    insert: () => qb,
    into: () => qb,
    values: (v: Partial<Row>) => {
      qb._values = v;
      return qb;
    },
    orIgnore: () => qb,
    onConflict: () => qb,
    orUpdate: () => qb,
    execute: async () => {
      insertIgnoringConflict(qb._values);
      return { identifiers: [], raw: [], generatedMaps: [] };
    },
  };

  const manager: any = {
    findOne: jest.fn(async (_e: unknown, opts: any) =>
      find(opts.where.month, opts.where.year),
    ),
    findOneBy: jest.fn(async (_e: unknown, where: any) =>
      find(where.month, where.year),
    ),
    findOneOrFail: jest.fn(async (_e: unknown, opts: any) => {
      const r = find(opts.where.month, opts.where.year);
      if (!r) throw new Error('EntityNotFound');
      return r;
    }),
    findOneByOrFail: jest.fn(async (_e: unknown, where: any) => {
      const r = find(where.month, where.year);
      if (!r) throw new Error('EntityNotFound');
      return r;
    }),
    create: jest.fn((_e: unknown, v: Partial<Row>) => ({ ...v })),
    // `save` = INSERT sin ON CONFLICT: ante duplicado, Postgres responde 23505.
    save: jest.fn(async (entity: Partial<Row>) => {
      writes.count++;
      if (raceRow) {
        table.push(raceRow);
        raceRow = undefined;
      }
      if (find(entity.month as number, entity.year as number)) {
        throw Object.assign(new Error('duplicate key'), { code: '23505' });
      }
      const row = {
        id: `row-${++seq}`,
        name: entity.name as string,
        month: entity.month as number,
        year: entity.year as number,
      };
      table.push(row);
      return row;
    }),
    insert: jest.fn(async (_e: unknown, v: Partial<Row>) => {
      insertIgnoringConflict(v);
      return { identifiers: [], raw: [], generatedMaps: [] };
    }),
    upsert: jest.fn(async (_e: unknown, v: Partial<Row>) => {
      insertIgnoringConflict(v);
      return { identifiers: [], raw: [], generatedMaps: [] };
    }),
    query: jest.fn(async (_sql: string, params: unknown[] = []) => {
      insertIgnoringConflict(pickValues(params));
      return [];
    }),
    createQueryBuilder: jest.fn(() => qb),
  };

  return { manager: manager as EntityManager, table, writes };
}

describe('budget-calendar.util (spec-040)', () => {
  describe('findOrCreateBudget', () => {
    it('crea el presupuesto vacío con nombre autogenerado si no existe', async () => {
      const { manager, table } = buildFakeManager();

      const budget = await util.findOrCreateBudget(manager, 2031, 3);

      expect(budget.month).toBe(3);
      expect(budget.year).toBe(2031);
      expect(budget.name).toBe('Presupuesto Marzo 2031');
      expect(table).toHaveLength(1);
      expect(table[0].name).toBe('Presupuesto Marzo 2031');
    });

    it('reutiliza el presupuesto existente sin escribir nada', async () => {
      const existing: Row = {
        id: 'existing-id',
        name: 'Mi presupuesto de marzo',
        month: 3,
        year: 2031,
      };
      const { manager, table, writes } = buildFakeManager({
        rows: [existing],
      });

      const budget = await util.findOrCreateBudget(manager, 2031, 3);

      expect(budget.id).toBe('existing-id');
      expect(budget.name).toBe('Mi presupuesto de marzo');
      expect(writes.count).toBe(0);
      expect(table).toHaveLength(1);
    });

    it('tolera un conflicto concurrente: no lanza y devuelve el presupuesto del ganador', async () => {
      const winner: Row = {
        id: 'winner-id',
        name: 'Presupuesto Marzo 2031',
        month: 3,
        year: 2031,
      };
      // El SELECT inicial no ve la fila; aparece antes del INSERT.
      const { manager, table } = buildFakeManager({ raceRow: winner });

      let budget: Budget | undefined;
      await expect(
        (async () => {
          budget = await util.findOrCreateBudget(manager, 2031, 3);
        })(),
      ).resolves.toBeUndefined();

      expect(budget?.id).toBe('winner-id');
      expect(table).toHaveLength(1);
    });

    it('dos llamadas consecutivas para el mismo mes dejan un solo presupuesto', async () => {
      const { manager, table } = buildFakeManager();

      const a = await util.findOrCreateBudget(manager, 2031, 8);
      const b = await util.findOrCreateBudget(manager, 2031, 8);

      expect(a.id).toBe(b.id);
      expect(table).toHaveLength(1);
    });
  });

  describe('findOrCreateBudgetForDate (nueva en spec-040)', () => {
    const originalTz = process.env.TZ;

    beforeAll(() => {
      // Zona al oeste de UTC: con `new Date('2031-03-01')` el mes local sería febrero.
      process.env.TZ = 'America/Bogota';
    });

    afterAll(() => {
      if (originalTz === undefined) delete process.env.TZ;
      else process.env.TZ = originalTz;
    });

    it('existe y es una función', () => {
      expect(typeof findOrCreateBudgetForDate).toBe('function');
    });

    it("'2031-03-15' resuelve mes 3 del año 2031", async () => {
      const { manager, table } = buildFakeManager();

      const budget = await findOrCreateBudgetForDate(manager, '2031-03-15');

      expect(budget.month).toBe(3);
      expect(budget.year).toBe(2031);
      expect(table).toHaveLength(1);
    });

    it("'2031-03-01' no cae en febrero por zona horaria", async () => {
      const { manager } = buildFakeManager();

      const budget = await findOrCreateBudgetForDate(manager, '2031-03-01');

      expect(budget.month).toBe(3);
      expect(budget.year).toBe(2031);
    });

    it("'2031-12-31' no pasa a enero de 2032 ni se corre de mes", async () => {
      const { manager } = buildFakeManager();

      const budget = await findOrCreateBudgetForDate(manager, '2031-12-31');

      expect(budget.month).toBe(12);
      expect(budget.year).toBe(2031);
    });

    it('reutiliza el presupuesto existente del mes de la fecha', async () => {
      const existing: Row = {
        id: 'existing-id',
        name: 'Ya existe',
        month: 3,
        year: 2031,
      };
      const { manager, writes } = buildFakeManager({ rows: [existing] });

      const budget = await findOrCreateBudgetForDate(manager, '2031-03-20');

      expect(budget.id).toBe('existing-id');
      expect(writes.count).toBe(0);
    });
  });
});
