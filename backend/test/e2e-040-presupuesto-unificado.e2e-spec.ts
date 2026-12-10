// spec-040 — Presupuesto unificado: gastos e ingresos del mes en el presupuesto,
// y eliminación de CDTs.
//
// Redactado en modo test-first (@tester), ANTES de la implementación: se espera
// que estos casos fallen (rojo) contra el código actual por COMPORTAMIENTO
// (no se crea presupuesto automáticamente, `GET /budgets/:id` no trae
// `incomes`, `POST /budgets` duplicado responde 500, `/cdts` existe, etc.).
//
// Cobertura (un `describe` por criterio de aceptación de backend):
//   AC-3  POST /expenses con date en mes sin presupuesto lo crea y vincula.
//   AC-4  Mes con presupuesto -> se reutiliza, no se crea otro.
//   AC-5  Dos creaciones simultáneas -> exactamente un presupuesto, sin 500.
//   AC-6  PATCH: asigna date a gasto sin presupuesto (lo vincula); con
//         presupuesto, cambiar date no lo mueve; budgetId:null -> 400 (T2, T3).
//   AC-7  POST /expenses sin date ni budgetId -> 400.
//   AC-8  POST /expenses/:id/duplicate a mes sin presupuesto lo crea y vincula.
//   AC-9  pay-off de deuda y purchase de meta crean el presupuesto si falta.
//   AC-10 POST/PATCH /incomes crean el presupuesto del mes; el ingreso no gana budgetId.
//   AC-11 GET /budgets/:id devuelve `incomes` del mes; totalIncome = su suma.
//   AC-13 POST /budgets sobre mes existente -> 409 (T4).
//   AC-14 POST /budgets/:id/duplicate hacia mes existente copia dentro de él.
//   AC-16 GET /cdts -> 404 (la verificación de que la tabla no existe y de que
//         no queda código `Cdt` se hace por revisión/migración, no aquí).
//
// NO cubiertos aquí:
//   AC-1, AC-2, AC-12, AC-17 -> UI, casos TC-040-* del manual.
//   AC-15 (migración de datos) -> NO es e2e. Verificación manual / ensayo en
//         una rama de Neon: contar gastos con `budgetId IS NULL` (esperado 0),
//         meses con ingresos sin presupuesto (esperado 0) y comparar totales
//         de gastos e ingresos antes/después de
//         `1787100000005-LinkExpensesAndIncomesToBudgets`.
//   AC-18 (MCP) -> casos TC-MCP-040-* del manual (y, si se decide, un bloque
//         e2e de MCP al implementar la Fase 6).
//
// Aislamiento: años lejanos (2030, 2031, 2032), que no tienen datos reales.
// Se toma una foto de los presupuestos existentes de esos años (y del año en
// curso) en `beforeAll`; en `afterAll` se borran todos los presupuestos
// NUEVOS (incluidos los auto-creados por el backend), que arrastran sus gastos
// en cascada. Los ingresos se borran por id (sobreviven al presupuesto).
//
// Excepción: `debts.payOff` fecha el gasto con la fecha de HOY (no
// parametrizable). El caso depende del mes en curso: si ese mes ya tenía
// presupuesto antes de la corrida, solo se comprueba el vínculo (puede pasar
// en verde contra el código actual); si no, se comprueba la auto-creación y el
// presupuesto se borra al final.

const setupTestEnv = () => {
  process.env.NODE_ENV = 'test';
  process.env.AUTH_EMAIL = 'test@example.com';
  process.env.AUTH_PASSWORD_HASH =
    '$2b$10$/74fvSxncNTtCHUFGAks.OsSLlwUAWVRuCkfE0sqK9wJUz6ThvIoe';
  process.env.JWT_SECRET = 'test-jwt-secret-min-32-chars-length-required-here';
  process.env.JWT_EXPIRES_IN = '30d';
  process.env.MCP_API_KEY = 'test-mcp-api-key-12345';
  process.env.DB_HOST = 'localhost';
  process.env.DB_PORT = '5433';
  process.env.DB_NAME = 'todo_db';
  process.env.DB_USER = 'todo_user';
  process.env.DB_PASSWORD = 'todo_password';
  process.env.FRONTEND_URL = 'http://localhost:5173';
};

setupTestEnv();

import { Test, TestingModule } from '@nestjs/testing';
import {
  INestApplication,
  RequestMethod,
  ValidationPipe,
} from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import cookieParser from 'cookie-parser';
import { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module';
import { HttpExceptionFilter } from './../src/common/filters/http-exception.filter';
import { TransformInterceptor } from './../src/common/interceptors/transform.interceptor';

const TEST_EMAIL = 'test@example.com';
const TEST_PASSWORD = 'TestPass123';

const pad = (n: number) => String(n).padStart(2, '0');
const num = (v: unknown) => Number(v);
const dateIn = (year: number, month: number, day = 10) =>
  `${year}-${pad(month)}-${pad(day)}`;

describe('spec-040 — Presupuesto unificado (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let authCookies: string[];

  const today = new Date();
  const curYear = today.getFullYear();
  const curMonth = today.getMonth() + 1;
  const SWEEP_YEARS = [2030, 2031, 2032, curYear];

  const createdExpenseIds: string[] = [];
  const createdIncomeIds: string[] = [];
  const createdDebtIds: string[] = [];
  const createdGoalIds: string[] = [];
  const preexistingBudgetIds = new Set<string>();

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1', {
      exclude: [
        { path: 'mcp', method: RequestMethod.POST },
        { path: 'mcp', method: RequestMethod.GET },
        { path: 'mcp', method: RequestMethod.DELETE },
      ],
    });
    app.use(cookieParser());
    app.enableCors({ origin: 'http://localhost:5173', credentials: true });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();
    dataSource = app.get(DataSource);

    const loginResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: TEST_EMAIL, password: TEST_PASSWORD })
      .expect(200);
    authCookies = loginResponse.headers['set-cookie'];

    // Foto de los presupuestos que ya existían: solo se borrarán los nuevos.
    for (const year of SWEEP_YEARS) {
      for (const b of await budgetsOfYear(year)) preexistingBudgetIds.add(b.id);
    }
  });

  afterAll(async () => {
    if (!app) return;
    const del = (path: string) =>
      request(app.getHttpServer()).delete(path).set('Cookie', authCookies);

    for (const id of [...createdExpenseIds].reverse()) {
      await del(`/api/v1/finances/expenses/${id}`);
    }
    for (const id of [...createdIncomeIds].reverse()) {
      await del(`/api/v1/finances/incomes/${id}`);
    }
    for (const id of [...createdDebtIds].reverse()) {
      await del(`/api/v1/finances/debts/${id}`);
    }
    for (const id of [...createdGoalIds].reverse()) {
      await del(`/api/v1/finances/savings/goals/${id}`);
    }
    // Presupuestos nuevos (creados por las pruebas o auto-creados por el backend).
    for (const year of SWEEP_YEARS) {
      for (const b of await budgetsOfYear(year)) {
        if (!preexistingBudgetIds.has(b.id)) {
          await del(`/api/v1/finances/budgets/${b.id}`);
        }
      }
    }
    await app.close();
  });

  // ─── Helpers ───────────────────────────────────────────────────────────────
  function api() {
    return request(app.getHttpServer());
  }
  const get = (path: string) => api().get(path).set('Cookie', authCookies);
  const post = (path: string, body: Record<string, unknown> = {}) =>
    api().post(path).set('Cookie', authCookies).send(body);
  const patch = (path: string, body: Record<string, unknown>) =>
    api().patch(path).set('Cookie', authCookies).send(body);

  async function budgetsOfYear(year: number): Promise<any[]> {
    const res = await get(`/api/v1/finances/budgets?year=${year}&limit=100`);
    return (res.body?.data as any[]) ?? [];
  }

  async function budgetsOfMonth(year: number, month: number): Promise<any[]> {
    const res = await get(
      `/api/v1/finances/budgets?year=${year}&month=${month}&limit=100`,
    ).expect(200);
    return res.body.data as any[];
  }

  async function getBudget(id: string) {
    const res = await get(`/api/v1/finances/budgets/${id}`).expect(200);
    return res.body.data;
  }

  async function createExpense(body: Record<string, unknown>) {
    const res = await post('/api/v1/finances/expenses', {
      description: '[E2E-040] Gasto de prueba',
      type: 'basico',
      ...body,
    });
    if (res.status === 201 && res.body?.data?.id) {
      createdExpenseIds.push(res.body.data.id);
    }
    return res;
  }

  async function createIncome(body: Record<string, unknown>) {
    const res = await post('/api/v1/finances/incomes', {
      description: '[E2E-040] Ingreso de prueba',
      type: 'otro',
      ...body,
    });
    if (res.status === 201 && res.body?.data?.id) {
      createdIncomeIds.push(res.body.data.id);
    }
    return res;
  }

  /** Crea un presupuesto vía API (cae en la limpieza por barrido). */
  async function createBudget(year: number, month: number, name?: string) {
    const res = await post('/api/v1/finances/budgets', {
      name: name ?? `[E2E-040] Presupuesto ${month}/${year}`,
      month,
      year,
    }).expect(201);
    return res.body.data;
  }

  // ═══ AC-3 ═════════════════════════════════════════════════════════════════
  describe('AC-3: gasto con date en un mes sin presupuesto crea el presupuesto y lo vincula', () => {
    it('crea "Presupuesto Marzo 2031" y vincula el gasto (create con amount + date)', async () => {
      expect(await budgetsOfMonth(2031, 3)).toHaveLength(0);

      const res = await createExpense({
        amount: 50000,
        date: dateIn(2031, 3, 15),
      });
      expect(res.status).toBe(201);
      expect(res.body.data.budget?.id).toBeTruthy();

      const budgets = await budgetsOfMonth(2031, 3);
      expect(budgets).toHaveLength(1);
      expect(budgets[0].name).toBe('Presupuesto Marzo 2031');
      expect(res.body.data.budget?.id).toBe(budgets[0].id);
    });

    it('el día 1 del mes cae en ese mes (sin desfase por zona horaria)', async () => {
      const res = await createExpense({
        amount: 1000,
        date: dateIn(2031, 3, 1),
      });
      expect(res.status).toBe(201);
      const budgets = await budgetsOfMonth(2031, 3);
      expect(budgets).toHaveLength(1);
      expect(res.body.data.budget?.id).toBe(budgets[0].id);
      // No debió crearse el presupuesto de febrero.
      expect(await budgetsOfMonth(2031, 2)).toHaveLength(0);
    });

    it('un gasto solo planeado con budgetId explícito no crea otro presupuesto', async () => {
      const [budget] = await budgetsOfMonth(2031, 3);
      const res = await createExpense({
        plannedAmount: 20000,
        budgetId: budget.id,
      });
      expect(res.status).toBe(201);
      expect(res.body.data.budget?.id).toBe(budget.id);
      expect(await budgetsOfMonth(2031, 3)).toHaveLength(1);
    });
  });

  // ═══ AC-4 ═════════════════════════════════════════════════════════════════
  describe('AC-4: si el mes ya tiene presupuesto, el gasto se vincula a él y no se crea otro', () => {
    it('vincula al presupuesto existente y el mes sigue teniendo uno solo', async () => {
      const existing = await createBudget(2031, 4, '[E2E-040] Abril propio');

      const res = await createExpense({
        amount: 30000,
        date: dateIn(2031, 4, 10),
      });
      expect(res.status).toBe(201);
      expect(res.body.data.budget?.id).toBe(existing.id);

      const budgets = await budgetsOfMonth(2031, 4);
      expect(budgets).toHaveLength(1);
      expect(budgets[0].name).toBe('[E2E-040] Abril propio');
    });
  });

  // ═══ AC-5 ═════════════════════════════════════════════════════════════════
  describe('AC-5: dos creaciones simultáneas producen exactamente un presupuesto y ningún 500', () => {
    it('Promise.all de 4 POST /expenses en un mes sin presupuesto', async () => {
      expect(await budgetsOfMonth(2031, 5)).toHaveLength(0);

      const results = await Promise.all(
        [1, 2, 3, 4].map((i) =>
          createExpense({
            description: `[E2E-040] Concurrente ${i}`,
            amount: 1000 * i,
            date: dateIn(2031, 5, 10 + i),
          }),
        ),
      );

      for (const r of results) {
        expect(r.status).toBe(201);
        expect(r.status).not.toBe(500);
      }
      const budgets = await budgetsOfMonth(2031, 5);
      expect(budgets).toHaveLength(1);
      const ids = new Set(results.map((r) => r.body.data.budget?.id));
      expect(ids.size).toBe(1);
      expect([...ids][0]).toBe(budgets[0].id);
    });

    it('un gasto y un ingreso simultáneos en un mes sin presupuesto comparten el presupuesto', async () => {
      expect(await budgetsOfMonth(2031, 6)).toHaveLength(0);
      const [e, i] = await Promise.all([
        createExpense({ amount: 5000, date: dateIn(2031, 6, 5) }),
        createIncome({ amount: 100000, date: dateIn(2031, 6, 6) }),
      ]);
      expect(e.status).toBe(201);
      expect(i.status).toBe(201);
      expect(await budgetsOfMonth(2031, 6)).toHaveLength(1);
    });
  });

  // ═══ AC-6 ═════════════════════════════════════════════════════════════════
  describe('AC-6: PATCH de date / budgetId (T2, T3)', () => {
    it('asignar date a un gasto sin presupuesto lo vincula y crea el presupuesto si falta', async () => {
      // Precondición "gasto sin presupuesto": con la regla nueva ya no se
      // puede crear por API, así que se inserta como dato heredado (legacy).
      const rows = await dataSource.query(
        `INSERT INTO expenses (description, "plannedAmount", type)
         VALUES ('[E2E-040] Legacy sin presupuesto', 10000, 'basico')
         RETURNING id`,
      );
      const id = rows[0].id as string;
      createdExpenseIds.push(id);
      expect(await budgetsOfMonth(2031, 7)).toHaveLength(0);

      const res = await patch(`/api/v1/finances/expenses/${id}`, {
        amount: 10000,
        date: dateIn(2031, 7, 20),
      });
      expect(res.status).toBe(200);
      expect(res.body.data.budget?.id).toBeTruthy();

      const budgets = await budgetsOfMonth(2031, 7);
      expect(budgets).toHaveLength(1);
      expect(budgets[0].name).toBe('Presupuesto Julio 2031');
      expect(res.body.data.budget?.id).toBe(budgets[0].id);
    });

    it('si el gasto ya tenía presupuesto, cambiar la date no lo mueve (T3)', async () => {
      const original = await createBudget(2031, 8);
      const created = await createExpense({
        plannedAmount: 15000,
        budgetId: original.id,
      });
      expect(created.status).toBe(201);

      const res = await patch(
        `/api/v1/finances/expenses/${created.body.data.id}`,
        { amount: 15000, date: dateIn(2031, 9, 3) },
      );
      expect(res.status).toBe(200);
      expect(res.body.data.budget?.id).toBe(original.id);
      // Tampoco se creó el presupuesto de septiembre por esta fecha.
      expect(await budgetsOfMonth(2031, 9)).toHaveLength(0);
    });

    it('PATCH budgetId: null en un gasto con date -> 400 (T2)', async () => {
      const created = await createExpense({
        amount: 8000,
        date: dateIn(2031, 8, 12),
      });
      expect(created.status).toBe(201);
      const res = await patch(
        `/api/v1/finances/expenses/${created.body.data.id}`,
        { budgetId: null },
      );
      expect(res.status).toBe(400);
      const after = await get(
        `/api/v1/finances/expenses/${created.body.data.id}`,
      ).expect(200);
      expect(after.body.data.budget?.id).toBe(created.body.data.budget?.id);
    });

    it('PATCH budgetId: null en un gasto sin date (solo plan) -> 400', async () => {
      const [budget] = await budgetsOfMonth(2031, 8);
      const created = await createExpense({
        plannedAmount: 9000,
        budgetId: budget.id,
      });
      expect(created.status).toBe(201);
      const res = await patch(
        `/api/v1/finances/expenses/${created.body.data.id}`,
        { budgetId: null },
      );
      expect(res.status).toBe(400);
    });
  });

  // ═══ AC-7 ═════════════════════════════════════════════════════════════════
  describe('AC-7: POST /expenses sin date ni budgetId -> 400', () => {
    it('solo plannedAmount, sin date ni budgetId', async () => {
      const res = await createExpense({ plannedAmount: 10000 });
      expect(res.status).toBe(400);
    });

    it('con budgetId y sin date sigue siendo válido (gasto planeado)', async () => {
      const budget = await createBudget(2031, 10);
      const res = await createExpense({
        plannedAmount: 10000,
        budgetId: budget.id,
      });
      expect(res.status).toBe(201);
      expect(res.body.data.budget?.id).toBe(budget.id);
    });
  });

  // ═══ AC-8 ═════════════════════════════════════════════════════════════════
  describe('AC-8: duplicar un gasto a un mes sin presupuesto lo crea y vincula la copia', () => {
    it('origen con fecha -> copia vinculada a "Presupuesto Febrero 2030" recién creado', async () => {
      const source = await createExpense({
        amount: 45000,
        date: dateIn(2030, 1, 15),
      });
      expect(source.status).toBe(201);
      expect(await budgetsOfMonth(2030, 2)).toHaveLength(0);

      const dup = await post(
        `/api/v1/finances/expenses/${source.body.data.id}/duplicate`,
        { month: 2, year: 2030 },
      );
      expect(dup.status).toBe(201);
      createdExpenseIds.push(dup.body.data.id);

      const budgets = await budgetsOfMonth(2030, 2);
      expect(budgets).toHaveLength(1);
      expect(budgets[0].name).toBe('Presupuesto Febrero 2030');
      expect(dup.body.data.budget?.id).toBe(budgets[0].id);
    });

    it('origen solo plan (sin fecha) -> copia vinculada al presupuesto destino creado', async () => {
      const srcBudget =
        (await budgetsOfMonth(2030, 1))[0] ?? (await createBudget(2030, 1));
      const source = await createExpense({
        plannedAmount: 60000,
        budgetId: srcBudget.id,
      });
      expect(source.status).toBe(201);
      expect(await budgetsOfMonth(2030, 3)).toHaveLength(0);

      const dup = await post(
        `/api/v1/finances/expenses/${source.body.data.id}/duplicate`,
        { month: 3, year: 2030 },
      );
      expect(dup.status).toBe(201);
      createdExpenseIds.push(dup.body.data.id);

      const budgets = await budgetsOfMonth(2030, 3);
      expect(budgets).toHaveLength(1);
      expect(dup.body.data.budget?.id).toBe(budgets[0].id);
    });
  });

  // ═══ AC-9 ═════════════════════════════════════════════════════════════════
  describe('AC-9: pay-off de deuda y purchase de meta crean el presupuesto si falta', () => {
    it('purchase de una meta con fecha en un mes sin presupuesto lo crea y vincula el retiro', async () => {
      const goalRes = await post('/api/v1/finances/savings/goals', {
        name: '[E2E-040] Meta compra',
        targetAmount: 200000,
        totalMonths: 2,
        startMonth: 1,
        startYear: 2032,
      });
      expect(goalRes.status).toBe(201);
      createdGoalIds.push(goalRes.body.data.id);
      expect(await budgetsOfMonth(2032, 9)).toHaveLength(0);

      const res = await post(
        `/api/v1/finances/savings/goals/${goalRes.body.data.id}/purchase`,
        { amount: 180000, date: dateIn(2032, 9, 12) },
      );
      expect(res.status).toBe(201);
      createdExpenseIds.push(res.body.data.expenseId);

      const budgets = await budgetsOfMonth(2032, 9);
      expect(budgets).toHaveLength(1);
      expect(budgets[0].name).toBe('Presupuesto Septiembre 2032');
      const expense = await get(
        `/api/v1/finances/expenses/${res.body.data.expenseId}`,
      ).expect(200);
      expect(expense.body.data.budget?.id).toBe(budgets[0].id);
    });

    it('pay-off de una deuda registra el pago en el presupuesto del mes en curso (lo crea si falta)', async () => {
      // El pago total se fecha con la fecha de hoy: depende del mes real.
      const hadBudget = (await budgetsOfMonth(curYear, curMonth)).length > 0;

      const debtRes = await post('/api/v1/finances/debts', {
        description: '[E2E-040] Deuda pay-off',
        productValue: 300000,
        installmentValue: 100000,
        totalInstallments: 3,
        startMonth: 1,
        startYear: 2031,
      });
      expect(debtRes.status).toBe(201);
      createdDebtIds.push(debtRes.body.data.id);

      const res = await post(
        `/api/v1/finances/debts/${debtRes.body.data.id}/pay-off`,
      );
      expect(res.status).toBe(201);
      createdExpenseIds.push(res.body.data.expenseId);

      const budgets = await budgetsOfMonth(curYear, curMonth);
      expect(budgets).toHaveLength(1);
      if (!hadBudget) {
        expect(budgets[0].name).toMatch(/^Presupuesto /);
      }
      const expense = await get(
        `/api/v1/finances/expenses/${res.body.data.expenseId}`,
      ).expect(200);
      expect(expense.body.data.budget?.id).toBe(budgets[0].id);
    });
  });

  // ═══ AC-10 ════════════════════════════════════════════════════════════════
  describe('AC-10: POST/PATCH /incomes crean el presupuesto del mes; el ingreso no gana budgetId', () => {
    it('POST con date en un mes sin presupuesto lo crea', async () => {
      expect(await budgetsOfMonth(2031, 12)).toHaveLength(0);
      const res = await createIncome({
        amount: 2500000,
        date: dateIn(2031, 12, 5),
        type: 'sueldo',
      });
      expect(res.status).toBe(201);
      expect(res.body.data).not.toHaveProperty('budgetId');

      const budgets = await budgetsOfMonth(2031, 12);
      expect(budgets).toHaveLength(1);
      expect(budgets[0].name).toBe('Presupuesto Diciembre 2031');
    });

    it('POST en un mes con presupuesto no crea otro', async () => {
      const res = await createIncome({
        amount: 100000,
        date: dateIn(2031, 12, 20),
      });
      expect(res.status).toBe(201);
      expect(await budgetsOfMonth(2031, 12)).toHaveLength(1);
    });

    it('PATCH que mueve la date a un mes sin presupuesto lo crea', async () => {
      const created = await createIncome({
        amount: 700000,
        date: dateIn(2031, 12, 25),
      });
      expect(created.status).toBe(201);
      expect(await budgetsOfMonth(2032, 4)).toHaveLength(0);

      const res = await patch(
        `/api/v1/finances/incomes/${created.body.data.id}`,
        { date: dateIn(2032, 4, 8) },
      );
      expect(res.status).toBe(200);
      expect(res.body.data).not.toHaveProperty('budgetId');

      const budgets = await budgetsOfMonth(2032, 4);
      expect(budgets).toHaveLength(1);
      expect(budgets[0].name).toBe('Presupuesto Abril 2032');
    });
  });

  // ═══ AC-11 ════════════════════════════════════════════════════════════════
  describe('AC-11: GET /budgets/:id devuelve incomes del mes y totalIncome coincide con su suma', () => {
    it('incluye solo los ingresos cuya date cae en el mes, ordenados por date', async () => {
      const budget = await createBudget(2030, 5);
      const a = await createIncome({
        description: '[E2E-040] Ingreso B',
        amount: 300000,
        date: dateIn(2030, 5, 20),
      });
      const b = await createIncome({
        description: '[E2E-040] Ingreso A',
        amount: 125000.5,
        date: dateIn(2030, 5, 2),
      });
      const otherMonth = await createIncome({
        description: '[E2E-040] Ingreso otro mes',
        amount: 999999,
        date: dateIn(2030, 6, 2),
      });
      expect(a.status).toBe(201);
      expect(b.status).toBe(201);
      expect(otherMonth.status).toBe(201);

      const detail = await getBudget(budget.id);
      expect(Array.isArray(detail.incomes)).toBe(true);
      const ids = (detail.incomes as any[]).map((i) => i.id);
      expect(ids).toEqual([b.body.data.id, a.body.data.id]);
      expect(ids).not.toContain(otherMonth.body.data.id);

      const sum = (detail.incomes as any[]).reduce(
        (acc, i) => acc + num(i.amount),
        0,
      );
      expect(num(detail.totalIncome)).toBeCloseTo(sum, 2);
      expect(num(detail.totalIncome)).toBeCloseTo(425000.5, 2);
    });

    it('un presupuesto sin ingresos devuelve incomes: [] y totalIncome 0', async () => {
      const budget = await createBudget(2030, 9);
      const detail = await getBudget(budget.id);
      expect(detail.incomes).toEqual([]);
      expect(num(detail.totalIncome)).toBe(0);
    });
  });

  // ═══ AC-13 ════════════════════════════════════════════════════════════════
  describe('AC-13: POST /budgets sobre un mes existente -> 409', () => {
    it('responde 409 "Budget already exists for month M/YYYY" (no 500)', async () => {
      await createBudget(2030, 10);
      const res = await post('/api/v1/finances/budgets', {
        name: '[E2E-040] Duplicado',
        month: 10,
        year: 2030,
      });
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Budget already exists for month 10/2030');
      expect(await budgetsOfMonth(2030, 10)).toHaveLength(1);
    });

    it('también responde 409 si el presupuesto del mes fue auto-creado por un gasto', async () => {
      const e = await createExpense({
        amount: 1000,
        date: dateIn(2030, 11, 4),
      });
      expect(e.status).toBe(201);
      const res = await post('/api/v1/finances/budgets', {
        name: '[E2E-040] Duplicado de auto-creado',
        month: 11,
        year: 2030,
      });
      expect(res.status).toBe(409);
    });
  });

  // ═══ AC-14 ════════════════════════════════════════════════════════════════
  describe('AC-14: duplicar presupuesto hacia un mes existente copia dentro de él', () => {
    it('copia los planeados al destino conservando su nombre y sus gastos', async () => {
      const source = await createBudget(2030, 7, '[E2E-040] Origen');
      const dest = await createBudget(2030, 8, '[E2E-040] Destino propio');

      const srcPlan = await createExpense({
        description: '[E2E-040] Plan origen',
        plannedAmount: 70000,
        budgetId: source.id,
      });
      expect(srcPlan.status).toBe(201);
      const destOwn = await createExpense({
        description: '[E2E-040] Gasto propio del destino',
        plannedAmount: 11000,
        budgetId: dest.id,
      });
      expect(destOwn.status).toBe(201);

      const res = await post(
        `/api/v1/finances/budgets/${source.id}/duplicate`,
        { month: 8, year: 2030 },
      );
      expect(res.status).toBe(201);

      expect(await budgetsOfMonth(2030, 8)).toHaveLength(1);
      const after = await getBudget(dest.id);
      expect(after.name).toBe('[E2E-040] Destino propio');
      const descriptions = (after.expenses as any[]).map((e) => e.description);
      expect(descriptions).toContain('[E2E-040] Gasto propio del destino');
      expect(descriptions).toContain('[E2E-040] Plan origen');
      expect(after.expenses).toHaveLength(2);
      // La copia es solo plan.
      const copy = (after.expenses as any[]).find(
        (e) => e.description === '[E2E-040] Plan origen',
      );
      expect(copy.amount).toBeNull();
      expect(copy.date).toBeNull();
    });
  });

  describe('AC-14: duplicar sobre el propio mes', () => {
    it('responde 400 y no duplica el plan', async () => {
      const budget = await createBudget(2032, 11, '[E2E-040] Mismo mes');
      await createExpense({
        description: '[E2E-040] Plan único',
        plannedAmount: 5000,
        budgetId: budget.id,
      });
      const res = await post(
        `/api/v1/finances/budgets/${budget.id}/duplicate`,
        { month: 11, year: 2032 },
      );
      expect(res.status).toBe(400);
      expect((await getBudget(budget.id)).expenses).toHaveLength(1);
    });
  });

  describe('AC-14 / decisión 9: ingresos al duplicar', () => {
    it('no los copia a un presupuesto que ya existía, sí a uno nuevo', async () => {
      const source = await createBudget(2032, 7, '[E2E-040] Con ingreso');
      await createIncome({
        description: '[E2E-040] Ingreso origen',
        amount: 100000,
        date: dateIn(2032, 7, 5),
      });
      const dest = await createBudget(2032, 8, '[E2E-040] Existente');

      const existing = await post(
        `/api/v1/finances/budgets/${source.id}/duplicate`,
        { month: 8, year: 2032 },
      );
      expect(existing.status).toBe(201);
      expect(existing.body.data.incomesCopied).toBe(0);
      expect((await getBudget(dest.id)).incomes).toEqual([]);

      const fresh = await post(
        `/api/v1/finances/budgets/${source.id}/duplicate`,
        { month: 10, year: 2032 },
      );
      expect(fresh.status).toBe(201);
      expect(fresh.body.data.incomesCopied).toBe(1);
    });
  });

  describe('Decisión 10: mover un presupuesto a un mes ocupado -> 409', () => {
    it('responde 409 y no cambia el presupuesto', async () => {
      const moving = await createBudget(2032, 5);
      await createBudget(2032, 6);
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/finances/budgets/${moving.id}`)
        .set('Cookie', authCookies)
        .send({ month: 6 });
      expect(res.status).toBe(409);
      expect((await getBudget(moving.id)).month).toBe(5);
    });
  });

  // ═══ AC-16 ════════════════════════════════════════════════════════════════
  describe('AC-16: CDTs eliminados', () => {
    it('GET /finances/cdts -> 404', async () => {
      const res = await get('/api/v1/finances/cdts');
      expect(res.status).toBe(404);
    });

    it('GET /finances/cdts/active -> 404', async () => {
      const res = await get('/api/v1/finances/cdts/active');
      expect(res.status).toBe(404);
    });

    it('POST /finances/cdts -> 404', async () => {
      const res = await post('/api/v1/finances/cdts', {
        bank: '[E2E-040] Banco',
        investedAmount: 1000000,
        interestRate: 0.1,
        startDate: '2031-01-01',
        endDate: '2032-01-01',
      });
      expect(res.status).toBe(404);
    });
  });
});
