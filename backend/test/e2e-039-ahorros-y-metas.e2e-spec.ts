// spec-039 — Ahorros: fondo general, aportes/retiros y metas de compra.
//
// Redactado en modo test-first (@tester), ANTES de la implementación: se espera
// que TODO este archivo esté en rojo hasta que spec-039 se implemente
// (`expenses.savingsMovement` / `savingsGoalId`, entidades `SavingsGoal` y
// `SavingsFund`, endpoints `/finances/savings/*`, totales de presupuesto sin
// retiros y las 8 tools MCP nuevas).
//
// Cobertura:
//   AC-1, AC-3 … AC-16 -> un `describe` por criterio.
//   AC-2  -> `it.todo`: se verifica en el ensayo de la migración (rama de Neon).
//   AC-5  -> API del saldo inicial aquí; la parte de UI es manual (test-039).
//   AC-17 -> `it.todo`: solo UI, casos TC-039-* del manual.
//   AC-18 -> `describe` MCP con los casos TC-MCP-039-001 … 026.
//
// Rate limit: el `ThrottlerModule` (10 req/min) no se registra cuando
// `NODE_ENV === 'test'` (ver `app.module.ts`), por lo que los casos MCP no
// necesitan agruparse en tandas. En una corrida manual contra un servidor real
// sí aplica el límite de 10 req/min.
//
// Aislamiento: los casos que solo necesitan "un mes propio" usan presupuestos
// en años lejanos (actual + 45…60), únicos de esta suite. Los casos que
// dependen del mes en curso (D7, D9, D10: "del mes en curso en adelante") usan
// el mes real de ejecución; sus presupuestos, si no existían, se registran y se
// borran al final, y los gastos creados en presupuestos reales se borran por id.
//
// Singleton: `savings_fund` es una sola fila. Se guarda `initialBalance` /
// `initialBalanceDate` originales y se restauran en `afterAll`. Las pruebas de
// saldos usan deltas contra una lectura base (hay datos reales en la DB).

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
import { AppModule } from './../src/app.module';
import { HttpExceptionFilter } from './../src/common/filters/http-exception.filter';
import { TransformInterceptor } from './../src/common/interceptors/transform.interceptor';

const TEST_EMAIL = 'test@example.com';
const TEST_PASSWORD = 'TestPass123';
const TEST_MCP_API_KEY = 'test-mcp-api-key-12345';
const RANDOM_UUID = '00000000-0000-4000-8000-000000000000';

/** Parses a StreamableHTTP/SSE body (`event: message\ndata: {...}`). */
function parseMcpSse(text: string): any {
  const line = text.split('\n').find((l) => l.startsWith('data: '));
  if (!line) throw new Error(`No SSE data line found in MCP response: ${text}`);
  return JSON.parse(line.slice('data: '.length));
}

function parseToolResult(rpcResponse: any): any {
  const text = rpcResponse.result?.content?.[0]?.text;
  if (text === undefined) return rpcResponse.result;
  return JSON.parse(text);
}

const pad = (n: number) => String(n).padStart(2, '0');
const num = (v: unknown) => Number(v);
const round2 = (n: number) => Math.round(n * 100) / 100;

/** month is 1-12. */
function shiftMonth(year: number, month: number, offset: number) {
  const idx = year * 12 + (month - 1) + offset;
  return { year: Math.floor(idx / 12), month: (idx % 12) + 1 };
}

function monthsOf(year: number, month: number, count: number) {
  return Array.from({ length: count }, (_, k) => shiftMonth(year, month, k));
}

describe('spec-039 — Ahorros: fondo general, aportes/retiros y metas (e2e)', () => {
  let app: INestApplication<App>;
  let authCookies: string[];
  let originalFund: {
    initialBalance: number;
    initialBalanceDate: string | null;
  };

  const createdExpenseIds: string[] = [];
  const createdGoalIds: string[] = [];
  const createdBudgetIds: string[] = [];
  const createdPurchaseIds: string[] = [];
  const createdCardIds: string[] = [];

  const today = new Date();
  const curYear = today.getFullYear();
  const curMonth = today.getMonth() + 1;
  const todayStr = `${curYear}-${pad(curMonth)}-${pad(today.getDate())}`;
  const dateIn = (year: number, month: number, day = 10) =>
    `${year}-${pad(month)}-${pad(day)}`;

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

    const loginResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: TEST_EMAIL, password: TEST_PASSWORD })
      .expect(200);
    authCookies = loginResponse.headers['set-cookie'];

    // Singleton `savings_fund`: guardar el valor original para restaurarlo.
    const summary = await request(app.getHttpServer())
      .get('/api/v1/finances/savings/summary')
      .set('Cookie', authCookies)
      .expect(200);
    originalFund = {
      initialBalance: num(summary.body.data.fund.initialBalance),
      initialBalanceDate: summary.body.data.fund.initialBalanceDate ?? null,
    };
  });

  afterAll(async () => {
    if (!app) return;
    const del = (path: string) =>
      request(app.getHttpServer()).delete(path).set('Cookie', authCookies);

    // Orden inverso de dependencias: gastos -> metas -> presupuestos -> deseos/tarjetas.
    for (const id of [...createdExpenseIds].reverse()) {
      await del(`/api/v1/finances/expenses/${id}`);
    }
    for (const id of [...createdGoalIds].reverse()) {
      await del(`/api/v1/finances/savings/goals/${id}`);
    }
    for (const id of [...createdBudgetIds].reverse()) {
      await del(`/api/v1/finances/budgets/${id}`);
    }
    // spec-040: los gastos con fecha auto-crean presupuestos. La suite usa los
    // años curYear+46 en adelante, donde no hay datos reales.
    const remaining = await request(app.getHttpServer())
      .get('/api/v1/finances/budgets')
      .query({ limit: 100 })
      .set('Cookie', authCookies);
    for (const b of remaining.body.data as { id: string; year: number }[]) {
      if (b.year >= curYear + 46) await del(`/api/v1/finances/budgets/${b.id}`);
    }
    for (const id of [...createdPurchaseIds].reverse()) {
      await del(`/api/v1/finances/purchases/${id}`);
    }
    for (const id of [...createdCardIds].reverse()) {
      await del(`/api/v1/finances/credit-cards/${id}`);
    }
    // Restaurar el singleton.
    await request(app.getHttpServer())
      .patch('/api/v1/finances/savings/fund')
      .set('Cookie', authCookies)
      .send({
        initialBalance: originalFund.initialBalance,
        initialBalanceDate: originalFund.initialBalanceDate,
      });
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

  async function findBudget(year: number, month: number) {
    const res = await get(
      `/api/v1/finances/budgets?year=${year}&month=${month}&limit=5`,
    ).expect(200);
    return (res.body.data as any[])[0] ?? null;
  }

  async function createBudget(year: number, month: number) {
    const res = await post('/api/v1/finances/budgets', {
      name: `[E2E-039] Presupuesto ${month}/${year}`,
      month,
      year,
    }).expect(201);
    createdBudgetIds.push(res.body.data.id);
    return res.body.data;
  }

  /** Devuelve el presupuesto del mes; si no existe lo crea y lo registra. */
  async function ensureBudget(year: number, month: number) {
    return (await findBudget(year, month)) ?? (await createBudget(year, month));
  }

  async function createExpense(body: Record<string, unknown>) {
    const res = await post('/api/v1/finances/expenses', {
      description: '[E2E-039] Gasto de prueba',
      type: 'basico',
      ...body,
    });
    if (res.status === 201 && res.body?.data?.id) {
      createdExpenseIds.push(res.body.data.id);
    }
    return res;
  }

  function getExpense(id: string) {
    return get(`/api/v1/finances/expenses/${id}`);
  }

  async function getGoal(id: string) {
    const res = await get(`/api/v1/finances/savings/goals/${id}`).expect(200);
    return res.body.data;
  }

  /** Registra para limpieza todos los gastos vinculados a la meta. */
  async function trackGoalMovements(goalId: string) {
    const goal = await getGoal(goalId);
    for (const m of goal.movements ?? []) {
      if (!createdExpenseIds.includes(m.id)) createdExpenseIds.push(m.id);
    }
    return goal;
  }

  /** Aportes materializados de la meta, ordenados por installmentNumber. */
  async function contributionsOf(goalId: string) {
    const goal = await getGoal(goalId);
    return (goal.movements as any[])
      .filter(
        (m) => m.savingsMovement === 'aporte' && m.installmentNumber !== null,
      )
      .sort((a, b) => a.installmentNumber - b.installmentNumber);
  }

  /**
   * Crea una meta registrando para limpieza: la meta, sus aportes y los
   * presupuestos que no existían antes (los que cree el servicio al materializar).
   */
  async function createGoal(body: Record<string, unknown>) {
    const startYear = body.startYear as number;
    const startMonth = body.startMonth as number;
    const total = (body.totalMonths as number) ?? 1;
    const months =
      Number.isInteger(total) && total >= 1 && total <= 120
        ? monthsOf(startYear, startMonth, total)
        : [];
    const before = await Promise.all(
      months.map((m) => findBudget(m.year, m.month)),
    );

    const res = await post('/api/v1/finances/savings/goals', {
      name: '[E2E-039] Meta',
      targetAmount: 900000,
      totalMonths: 3,
      ...body,
    });

    if (res.status === 201) {
      createdGoalIds.push(res.body.data.id);
      await trackGoalMovements(res.body.data.id);
      for (let i = 0; i < months.length; i++) {
        if (before[i] === null) {
          const created = await findBudget(months[i].year, months[i].month);
          if (created && !createdBudgetIds.includes(created.id)) {
            createdBudgetIds.push(created.id);
          }
        }
      }
    }
    return res;
  }

  async function createPurchase(
    overrides: Record<string, unknown> = {},
  ): Promise<any> {
    const res = await post('/api/v1/finances/purchases', {
      description: '[E2E-039] Deseo',
      estimatedPrice: 1500000,
      ...overrides,
    }).expect(201);
    createdPurchaseIds.push(res.body.data.id);
    return res.body.data;
  }

  async function summary() {
    const res = await get('/api/v1/finances/savings/summary').expect(200);
    return res.body.data;
  }

  function executeContribution(
    expenseId: string,
    amount: number,
    date = todayStr,
  ) {
    return patch(`/api/v1/finances/expenses/${expenseId}`, { amount, date });
  }

  // ═══ AC-1 ═════════════════════════════════════════════════════════════════
  describe('AC-1: todo gasto ahorro tiene savingsMovement; el resto lo tiene en null', () => {
    const Y = curYear + 46;

    it('un gasto ahorro sin savingsMovement se crea como aporte', async () => {
      const res = await createExpense({
        description: '[E2E-039] AC1 ahorro sin movimiento',
        type: 'ahorro',
        amount: 100000,
        date: dateIn(Y, 1),
      });
      expect(res.status).toBe(201);
      expect(res.body.data.savingsMovement).toBe('aporte');
      expect(res.body.data.savingsGoal ?? null).toBeNull();
    });

    it('un gasto ahorro con savingsMovement retiro conserva retiro', async () => {
      const res = await createExpense({
        description: '[E2E-039] AC1 retiro',
        type: 'ahorro',
        savingsMovement: 'retiro',
        amount: 50000,
        date: dateIn(Y, 1),
      });
      expect(res.status).toBe(201);
      expect(res.body.data.savingsMovement).toBe('retiro');
    });

    it('un gasto de otro tipo tiene savingsMovement null', async () => {
      const res = await createExpense({
        description: '[E2E-039] AC1 basico',
        type: 'basico',
        amount: 10000,
        date: dateIn(Y, 1),
      });
      expect(res.status).toBe(201);
      expect(res.body.data.savingsMovement).toBeNull();
    });

    it('rechaza un savingsMovement fuera del enum con 400', async () => {
      const res = await createExpense({
        type: 'ahorro',
        savingsMovement: 'transferencia',
        amount: 1000,
        date: dateIn(Y, 1),
      });
      expect(res.status).toBe(400);
    });

    it('GET /finances/expenses y GET /:id exponen savingsMovement y savingsGoal', async () => {
      const created = await createExpense({
        description: '[E2E-039] AC1 lectura',
        type: 'ahorro',
        amount: 1000,
        date: dateIn(Y, 1),
      });
      const one = await getExpense(created.body.data.id).expect(200);
      expect(one.body.data).toHaveProperty('savingsMovement', 'aporte');
      expect(one.body.data).toHaveProperty('savingsGoal');
    });
  });

  // ═══ AC-2 ═════════════════════════════════════════════════════════════════
  describe('AC-2: migración — gastos ahorro existentes pasan a aporte', () => {
    it.todo(
      'Se verifica en el ensayo de migración (rama de Neon, Fase 8 del spec): conteo de gastos `ahorro` antes/después, todos `aporte`, y totales mensuales históricos sin cambios. No es automatizable en e2e porque la DB de pruebas ya está migrada.',
    );
  });

  // ═══ AC-3 ═════════════════════════════════════════════════════════════════
  describe('AC-3: savingsMovement / savingsGoalId solo con tipo ahorro; cambiar de tipo los limpia', () => {
    const Y = curYear + 46;
    let goalId: string;

    beforeAll(async () => {
      const res = await createGoal({
        name: '[E2E-039] AC3 meta',
        startMonth: 3,
        startYear: Y,
        totalMonths: 2,
      });
      goalId = res.body.data.id;
    });

    it('POST con tipo distinto de ahorro y savingsMovement responde 400', async () => {
      const res = await createExpense({
        type: 'basico',
        savingsMovement: 'aporte',
        amount: 1000,
        date: dateIn(Y, 6),
      });
      expect(res.status).toBe(400);
    });

    it('POST con tipo distinto de ahorro y savingsGoalId responde 400', async () => {
      const res = await createExpense({
        type: 'lujo',
        savingsGoalId: goalId,
        amount: 1000,
        date: dateIn(Y, 6),
      });
      expect(res.status).toBe(400);
    });

    it('PATCH que agrega savingsMovement a un gasto no ahorro responde 400', async () => {
      const created = await createExpense({
        type: 'basico',
        amount: 1000,
        date: dateIn(Y, 6),
      });
      const res = await patch(
        `/api/v1/finances/expenses/${created.body.data.id}`,
        { savingsMovement: 'retiro' },
      );
      expect(res.status).toBe(400);
    });

    it('cambiar el tipo de un ahorro con meta a otro tipo limpia savingsMovement y savingsGoal', async () => {
      const created = await createExpense({
        description: '[E2E-039] AC3 retiro vinculado',
        type: 'ahorro',
        savingsMovement: 'retiro',
        savingsGoalId: goalId,
        amount: 5000,
        date: dateIn(Y, 6),
      });
      expect(created.status).toBe(201);
      expect(created.body.data.savingsGoal).toMatchObject({ id: goalId });

      const updated = await patch(
        `/api/v1/finances/expenses/${created.body.data.id}`,
        { type: 'lujo' },
      ).expect(200);
      expect(updated.body.data.type).toBe('lujo');
      expect(updated.body.data.savingsMovement).toBeNull();
      expect(updated.body.data.savingsGoal ?? null).toBeNull();
    });
  });

  // ═══ AC-4 ═════════════════════════════════════════════════════════════════
  describe('AC-4: los retiros quedan fuera de los totales del mes y se reportan en savingsWithdrawals', () => {
    const Y = curYear + 47;
    let budget: any;
    let cardId: string;
    let withdrawalId: string;

    beforeAll(async () => {
      budget = await createBudget(Y, 1);
      const card = await post('/api/v1/finances/credit-cards', {
        name: '[E2E-039] Visa',
        bank: 'Banco de pruebas',
        interestRate: 0.2,
        monthlyFee: 5000,
        totalLimit: 2000000,
        availableLimit: 1500000,
      }).expect(201);
      cardId = card.body.data.id;
      createdCardIds.push(cardId);

      // aporte planeado 100000 + básico planeado 50000 + retiro planeado 300000
      await createExpense({
        description: '[E2E-039] AC4 aporte',
        type: 'ahorro',
        savingsMovement: 'aporte',
        plannedAmount: 100000,
        budgetId: budget.id,
      });
      await createExpense({
        description: '[E2E-039] AC4 básico',
        type: 'basico',
        plannedAmount: 50000,
        budgetId: budget.id,
      });
      const w = await createExpense({
        description: '[E2E-039] AC4 retiro planeado',
        type: 'ahorro',
        savingsMovement: 'retiro',
        plannedAmount: 300000,
        budgetId: budget.id,
      });
      withdrawalId = w.body.data.id;
    });

    const monthlySummary = async () =>
      (
        await get(
          `/api/v1/finances/budgets/monthly-summary?year=${Y}&month=1`,
        ).expect(200)
      ).body.data;
    const detail = async () =>
      (await get(`/api/v1/finances/budgets/${budget.id}`).expect(200)).body
        .data;
    const ahorroRow = (d: any) =>
      (d.byType as any[]).find((r) => r.type === 'ahorro');

    it('monthly-summary excluye el retiro planeado de plannedTotal y byType.ahorro', async () => {
      const s = await monthlySummary();
      expect(num(s.plannedTotal)).toBe(150000);
      expect(num(ahorroRow(s).planned)).toBe(100000);
      expect(num(s.pendingPlannedTotal)).toBe(150000);
      expect(s.savingsWithdrawals).toEqual({
        planned: 300000,
        executed: 0,
        pending: 300000,
        count: 1,
      });
    });

    it('GET /budgets/:id aplica la misma regla y conserva la fila del retiro en expenses', async () => {
      const d = await detail();
      expect(num(d.plannedTotal)).toBe(150000);
      expect(num(d.variance)).toBe(150000);
      expect(num(ahorroRow(d).planned)).toBe(100000);
      expect(d.savingsWithdrawals).toEqual({
        planned: 300000,
        executed: 0,
        pending: 300000,
        count: 1,
      });
      expect((d.expenses as any[]).some((e) => e.id === withdrawalId)).toBe(
        true,
      );
    });

    it('ejecutar el retiro sube savingsWithdrawals.executed y no toca executedTotal ni variance', async () => {
      await patch(`/api/v1/finances/expenses/${withdrawalId}`, {
        amount: 280000,
        date: dateIn(Y, 1, 15),
      }).expect(200);
      const s = await monthlySummary();
      expect(s.savingsWithdrawals).toEqual({
        planned: 300000,
        executed: 280000,
        pending: 0,
        count: 1,
      });
      expect(num(s.executedTotal)).toBe(0);
      expect(num(s.variance)).toBe(150000);
      expect(num(s.unplannedTotal)).toBe(0);
    });

    it('un retiro ejecutado sin plan no suma a unplannedTotal', async () => {
      await createExpense({
        description: '[E2E-039] AC4 retiro sin plan',
        type: 'ahorro',
        savingsMovement: 'retiro',
        amount: 40000,
        date: dateIn(Y, 1, 20),
        budgetId: budget.id,
      });
      const s = await monthlySummary();
      expect(num(s.unplannedTotal)).toBe(0);
      expect(s.savingsWithdrawals.count).toBe(2);
      expect(num(s.savingsWithdrawals.executed)).toBe(320000);
    });

    it('un aporte ejecutado sigue contando como gasto del mes', async () => {
      await createExpense({
        description: '[E2E-039] AC4 aporte ejecutado',
        type: 'ahorro',
        savingsMovement: 'aporte',
        amount: 60000,
        date: dateIn(Y, 1, 22),
        budgetId: budget.id,
      });
      const s = await monthlySummary();
      expect(num(s.executedTotal)).toBe(60000);
      expect(num(ahorroRow(s).executed)).toBe(60000);
    });

    it('un retiro pagado con tarjeta sí suma en cardTotals (D11) pero no en los totales', async () => {
      const before = await monthlySummary();
      await createExpense({
        description: '[E2E-039] AC4 retiro con tarjeta',
        type: 'ahorro',
        savingsMovement: 'retiro',
        amount: 25000,
        date: dateIn(Y, 1, 25),
        budgetId: budget.id,
        creditCardId: cardId,
      });
      const after = await monthlySummary();
      const row = (after.cardTotals as any[]).find(
        (r) => r.creditCardId === cardId,
      );
      expect(num(row?.executed)).toBe(25000);
      expect(num(after.executedTotal)).toBe(num(before.executedTotal));
      expect(num(after.savingsWithdrawals.executed)).toBe(
        num(before.savingsWithdrawals.executed) + 25000,
      );
    });
  });

  // ═══ AC-5 ═════════════════════════════════════════════════════════════════
  describe('AC-5: registrar y editar el saldo inicial del fondo general', () => {
    it('PATCH /finances/savings/fund guarda saldo y fecha, y devuelve el shape de summary.fund', async () => {
      const res = await patch('/api/v1/finances/savings/fund', {
        initialBalance: 1250000,
        initialBalanceDate: '2026-12-01',
      }).expect(200);
      expect(num(res.body.data.initialBalance)).toBe(1250000);
      expect(res.body.data.initialBalanceDate).toBe('2026-12-01');
      expect(res.body.data).toHaveProperty('balance');
      expect(res.body.data).toHaveProperty('projectedBalance');

      const s = await summary();
      expect(num(s.fund.initialBalance)).toBe(1250000);
    });

    it('es editable de nuevo y acepta limpiar la fecha con null', async () => {
      const res = await patch('/api/v1/finances/savings/fund', {
        initialBalance: 800000,
        initialBalanceDate: null,
      }).expect(200);
      expect(num(res.body.data.initialBalance)).toBe(800000);
      expect(res.body.data.initialBalanceDate).toBeNull();
    });

    it('un PATCH parcial solo cambia lo enviado', async () => {
      await patch('/api/v1/finances/savings/fund', {
        initialBalance: 700000,
        initialBalanceDate: '2026-11-15',
      }).expect(200);
      const res = await patch('/api/v1/finances/savings/fund', {
        initialBalance: 710000,
      }).expect(200);
      expect(num(res.body.data.initialBalance)).toBe(710000);
      expect(res.body.data.initialBalanceDate).toBe('2026-11-15');
    });

    it('rechaza un saldo negativo y una fecha inválida con 400', async () => {
      await patch('/api/v1/finances/savings/fund', {
        initialBalance: -1,
      }).expect(400);
      await patch('/api/v1/finances/savings/fund', {
        initialBalanceDate: 'no-es-fecha',
      }).expect(400);
    });

    it.todo(
      'UI del editor del saldo inicial: ver TC-039-002 en test-039 (manual).',
    );
  });

  // ═══ AC-6 ═════════════════════════════════════════════════════════════════
  describe('AC-6: GET /finances/savings/summary — saldos e invariante', () => {
    const Y = curYear + 50;

    const expectInvariants = (s: any) => {
      expect(round2(num(s.fund.balance) + num(s.earmarkedBalance))).toBeCloseTo(
        num(s.totalBalance),
        2,
      );
      expect(
        round2(num(s.fund.projectedBalance) + num(s.earmarkedProjectedBalance)),
      ).toBeCloseTo(num(s.projectedTotalBalance), 2);
    };

    it('expone el shape completo del contrato', async () => {
      const s = await summary();
      expect(s).toEqual(
        expect.objectContaining({
          fund: expect.objectContaining({
            initialBalance: expect.anything(),
            balance: expect.anything(),
            projectedBalance: expect.anything(),
          }),
          earmarkedBalance: expect.anything(),
          earmarkedProjectedBalance: expect.anything(),
          totalBalance: expect.anything(),
          projectedTotalBalance: expect.anything(),
          activeGoalsCount: expect.anything(),
        }),
      );
      expect(s.fund).toHaveProperty('initialBalanceDate');
      expectInvariants(s);
    });

    it('totalBalance = inicial + aportes ejecutados - retiros ejecutados; el proyectado suma lo planeado', async () => {
      await patch('/api/v1/finances/savings/fund', {
        initialBalance: 1000000,
      }).expect(200);
      const base = await summary();

      // Aporte suelto ejecutado (fondo), retiro suelto ejecutado (fondo).
      await createExpense({
        description: '[E2E-039] AC6 aporte suelto',
        type: 'ahorro',
        amount: 200000,
        date: dateIn(Y, 12),
      });
      await createExpense({
        description: '[E2E-039] AC6 retiro suelto',
        type: 'ahorro',
        savingsMovement: 'retiro',
        amount: 50000,
        date: dateIn(Y, 12),
      });
      // Aporte suelto solo planeado: no cuenta en el saldo, sí en el proyectado.
      await createExpense({
        description: '[E2E-039] AC6 aporte planeado',
        type: 'ahorro',
        plannedAmount: 70000,
        // spec-040: un gasto sin fecha necesita budgetId.
        budgetId: (await ensureBudget(Y, 12)).id,
      });

      const s = await summary();
      expect(num(s.totalBalance) - num(base.totalBalance)).toBe(150000);
      expect(
        num(s.projectedTotalBalance) - num(base.projectedTotalBalance),
      ).toBe(220000);
      expect(num(s.fund.balance) - num(base.fund.balance)).toBe(150000);
      expect(num(s.earmarkedBalance)).toBe(num(base.earmarkedBalance));
      expectInvariants(s);
    });

    it('una meta activa aparta su saldo ejecutado y el invariante se mantiene', async () => {
      const base = await summary();
      const res = await createGoal({
        name: '[E2E-039] AC6 meta',
        targetAmount: 900000,
        totalMonths: 3,
        startMonth: 1,
        startYear: Y,
      });
      expect(res.status).toBe(201);
      const goalId = res.body.data.id;

      // Los aportes recién materializados son solo planeados: solo mueven el proyectado.
      const afterCreate = await summary();
      expect(num(afterCreate.totalBalance)).toBe(num(base.totalBalance));
      expect(
        num(afterCreate.projectedTotalBalance) -
          num(base.projectedTotalBalance),
      ).toBe(900000);
      expect(afterCreate.activeGoalsCount - base.activeGoalsCount).toBe(1);

      // Ejecutar el primer aporte (300000): sube total y apartado, el fondo no cambia.
      const [first] = await contributionsOf(goalId);
      await executeContribution(first.id, 300000, dateIn(Y, 1, 5)).expect(200);

      const s = await summary();
      expect(num(s.totalBalance) - num(afterCreate.totalBalance)).toBe(300000);
      expect(num(s.earmarkedBalance) - num(afterCreate.earmarkedBalance)).toBe(
        300000,
      );
      expect(num(s.fund.balance)).toBe(num(afterCreate.fund.balance));
      expectInvariants(s);
    });
  });

  // ═══ AC-7 ═════════════════════════════════════════════════════════════════
  describe('AC-7: crear una meta materializa N aportes planeados', () => {
    const Y = curYear + 51;

    it('crea 3 aportes "Aporte k/3 — <nombre>" en meses consecutivos que suman exactamente el objetivo', async () => {
      // Diciembre ya existe: debe reutilizarse; noviembre y enero se crean.
      const december = await createBudget(Y, 12);

      const res = await createGoal({
        name: '[E2E-039] Viaje',
        targetAmount: 1000000,
        totalMonths: 3,
        startMonth: 11,
        startYear: Y,
      });
      expect(res.status).toBe(201);
      const goal = res.body.data;
      expect(goal.status).toBe('activa');
      expect(num(goal.targetAmount)).toBe(1000000);
      expect(num(goal.progressPct)).toBe(0);

      const contributions = await contributionsOf(goal.id);
      expect(contributions).toHaveLength(3);
      expect(contributions.map((c) => c.description)).toEqual([
        'Aporte 1/3 — [E2E-039] Viaje',
        'Aporte 2/3 — [E2E-039] Viaje',
        'Aporte 3/3 — [E2E-039] Viaje',
      ]);
      expect(contributions.map((c) => num(c.plannedAmount))).toEqual([
        333333.33, 333333.33, 333333.34,
      ]);
      expect(
        round2(contributions.reduce((a, c) => a + num(c.plannedAmount), 0)),
      ).toBe(1000000);
      for (const c of contributions) {
        expect(c.type).toBe('ahorro');
        expect(c.savingsMovement).toBe('aporte');
        expect(c.amount).toBeNull();
        expect(c.date).toBeNull();
      }
    });

    it('cada aporte queda en el presupuesto de su mes, creando los que faltan y reutilizando el existente', async () => {
      const goals = await get(
        '/api/v1/finances/savings/goals?status=activa',
      ).expect(200);
      const goal = (goals.body.data as any[]).find(
        (g) => g.name === '[E2E-039] Viaje',
      );
      const detail = await getGoal(goal.id);
      const budgetsByMonth = new Map<string, string>();
      for (const m of detail.movements as any[]) {
        expect(m.budget).toBeTruthy();
        budgetsByMonth.set(`${m.budget.year}-${m.budget.month}`, m.budget.id);
      }
      expect([...budgetsByMonth.keys()].sort()).toEqual(
        [`${Y}-11`, `${Y}-12`, `${Y + 1}-1`].sort(),
      );
      const december = await findBudget(Y, 12);
      expect(budgetsByMonth.get(`${Y}-12`)).toBe(december.id);
      // Los presupuestos que faltaban se crearon con nombre autogenerado.
      const november = await findBudget(Y, 11);
      expect(november.name).toBe(`Presupuesto Noviembre ${Y}`);
      expect(await findBudget(Y + 1, 1)).not.toBeNull();
    });

    it('rechaza totalMonths fuera de 1–120, targetAmount <= 0 y campos desconocidos', async () => {
      for (const bad of [
        { totalMonths: 0 },
        { totalMonths: 121 },
        { targetAmount: 0 },
        { targetAmount: -5 },
        { startMonth: 13 },
        { foo: 'bar' },
      ]) {
        const res = await createGoal({
          startMonth: 1,
          startYear: curYear + 52,
          ...bad,
        });
        expect(res.status).toBe(400);
      }
    });
  });

  // ═══ AC-8 ═════════════════════════════════════════════════════════════════
  describe('AC-8: saldo de la meta = aportes ejecutados - retiros ejecutados', () => {
    const Y = curYear + 53;
    let goalId: string;
    let contributions: any[];

    beforeAll(async () => {
      const res = await createGoal({
        name: '[E2E-039] AC8',
        targetAmount: 900000,
        totalMonths: 3,
        startMonth: 1,
        startYear: Y,
      });
      goalId = res.body.data.id;
      contributions = await contributionsOf(goalId);
    });

    it('los aportes solo planeados no cuentan en el saldo, sí en el proyectado', async () => {
      const g = await getGoal(goalId);
      expect(num(g.contributedAmount)).toBe(0);
      expect(num(g.balance)).toBe(0);
      expect(num(g.projectedBalance)).toBe(900000);
      expect(g.contributionsExecuted).toBe(0);
      expect(g.contributionsTotal).toBe(3);
      expect(g.nextContribution).toBeTruthy();
    });

    it('ejecutar un aporte sube contributedAmount, balance, progreso y contributionsExecuted', async () => {
      await executeContribution(
        contributions[0].id,
        350000,
        dateIn(Y, 1, 5),
      ).expect(200);
      const g = await getGoal(goalId);
      expect(num(g.contributedAmount)).toBe(350000);
      expect(num(g.balance)).toBe(350000);
      expect(g.contributionsExecuted).toBe(1);
      expect(num(g.progressPct)).toBeCloseTo((350000 / 900000) * 100, 1);
      expect(g.isFullyFunded).toBe(false);
    });

    it('un retiro ejecutado vinculado baja el saldo; uno planeado no', async () => {
      await createExpense({
        description: '[E2E-039] AC8 retiro',
        type: 'ahorro',
        savingsMovement: 'retiro',
        savingsGoalId: goalId,
        amount: 100000,
        date: dateIn(Y, 1, 20),
      });
      await createExpense({
        description: '[E2E-039] AC8 retiro planeado',
        type: 'ahorro',
        savingsMovement: 'retiro',
        savingsGoalId: goalId,
        plannedAmount: 999999,
        // spec-040: un gasto sin fecha necesita budgetId.
        budgetId: (await ensureBudget(Y, 1)).id,
      });
      const g = await getGoal(goalId);
      expect(num(g.withdrawnAmount)).toBe(100000);
      expect(num(g.balance)).toBe(250000);
    });

    it('GET /finances/savings/goals lista la meta con los campos derivados', async () => {
      const res = await get('/api/v1/finances/savings/goals').expect(200);
      const listed = (res.body.data as any[]).find((g) => g.id === goalId);
      expect(listed).toEqual(
        expect.objectContaining({
          contributedAmount: expect.anything(),
          withdrawnAmount: expect.anything(),
          balance: expect.anything(),
          projectedBalance: expect.anything(),
          progressPct: expect.anything(),
          contributionsExecuted: expect.anything(),
          contributionsTotal: expect.anything(),
          isFullyFunded: expect.anything(),
        }),
      );
      expect(listed).toHaveProperty('nextContribution');
    });

    it('?status= filtra las metas', async () => {
      const activas = await get(
        '/api/v1/finances/savings/goals?status=activa',
      ).expect(200);
      expect(
        (activas.body.data as any[]).every((g) => g.status === 'activa'),
      ).toBe(true);
      expect((activas.body.data as any[]).some((g) => g.id === goalId)).toBe(
        true,
      );
      const canceladas = await get(
        '/api/v1/finances/savings/goals?status=cancelada',
      ).expect(200);
      expect((canceladas.body.data as any[]).some((g) => g.id === goalId)).toBe(
        false,
      );
      await get('/api/v1/finances/savings/goals?status=x').expect(400);
    });
  });

  // ═══ AC-9 ═════════════════════════════════════════════════════════════════
  describe('AC-9: editar una meta redistribuye lo que falta entre los meses futuros (D9)', () => {
    it('cambiar el objetivo redistribuye solo los aportes futuros y la suma sigue igual al objetivo', async () => {
      // Mes en curso + 3 futuros. m0 (≤ mes actual) queda intacto.
      const res = await createGoal({
        name: '[E2E-039] AC9',
        targetAmount: 1200000,
        totalMonths: 4,
        startMonth: curMonth,
        startYear: curYear,
      });
      expect(res.status).toBe(201);
      const goalId = res.body.data.id;
      const before = await contributionsOf(goalId);
      expect(before.map((c) => num(c.plannedAmount))).toEqual([
        300000, 300000, 300000, 300000,
      ]);

      await patch(`/api/v1/finances/savings/goals/${goalId}`, {
        targetAmount: 1500000,
      }).expect(200);

      const after = await contributionsOf(goalId);
      expect(after).toHaveLength(4);
      expect(num(after[0].plannedAmount)).toBe(300000);
      expect(after.slice(1).map((c) => num(c.plannedAmount))).toEqual([
        400000, 400000, 400000,
      ]);
      expect(round2(after.reduce((a, c) => a + num(c.plannedAmount), 0))).toBe(
        1500000,
      );
      // Los aportes pasados/actual conservan su id; no se recrean.
      expect(after[0].id).toBe(before[0].id);
    });

    it('cambiar el nombre actualiza la descripción de todos los aportes', async () => {
      const res = await createGoal({
        name: '[E2E-039] AC9 nombre',
        targetAmount: 600000,
        totalMonths: 3,
        startMonth: curMonth,
        startYear: curYear,
      });
      const goalId = res.body.data.id;
      await patch(`/api/v1/finances/savings/goals/${goalId}`, {
        name: '[E2E-039] AC9 renombrada',
      }).expect(200);
      const after = await contributionsOf(goalId);
      expect(after.map((c) => c.description)).toEqual([
        'Aporte 1/3 — [E2E-039] AC9 renombrada',
        'Aporte 2/3 — [E2E-039] AC9 renombrada',
        'Aporte 3/3 — [E2E-039] AC9 renombrada',
      ]);
    });

    it('ampliar totalMonths redistribuye lo que falta y mantiene la suma', async () => {
      const res = await createGoal({
        name: '[E2E-039] AC9 meses',
        targetAmount: 1200000,
        totalMonths: 4,
        startMonth: curMonth,
        startYear: curYear,
      });
      const goalId = res.body.data.id;
      const patchRes = await patch(`/api/v1/finances/savings/goals/${goalId}`, {
        totalMonths: 5,
      });
      expect(patchRes.status).toBe(200);
      await trackGoalMovements(goalId);
      // Posibles presupuestos nuevos en el mes extra.
      const extra = shiftMonth(curYear, curMonth, 4);
      const b = await findBudget(extra.year, extra.month);
      if (
        b &&
        !createdBudgetIds.includes(b.id) &&
        b.name?.startsWith('Presupuesto')
      ) {
        // Solo se registra para limpieza si lo creó la meta (nombre autogenerado).
        createdBudgetIds.push(b.id);
      }
      const after = await contributionsOf(goalId);
      expect(after).toHaveLength(5);
      expect(num(after[0].plannedAmount)).toBe(300000);
      expect(round2(after.reduce((a, c) => a + num(c.plannedAmount), 0))).toBe(
        1200000,
      );
    });

    it('conserva un aporte futuro ya ejecutado y lo cuenta como comprometido', async () => {
      const res = await createGoal({
        name: '[E2E-039] AC9 adelantado',
        targetAmount: 900000,
        totalMonths: 3,
        startMonth: curMonth,
        startYear: curYear,
      });
      const goalId = res.body.data.id;
      const before = await contributionsOf(goalId);
      await executeContribution(before[2].id, 300000).expect(200);

      await patch(`/api/v1/finances/savings/goals/${goalId}`, {
        targetAmount: 1200000,
      }).expect(200);

      const after = await contributionsOf(goalId);
      await trackGoalMovements(goalId);
      expect(after.map((c) => c.installmentNumber)).toEqual([1, 2, 3]);
      expect(after[2].id).toBe(before[2].id);
      expect(num(after[2].amount)).toBe(300000);
      expect(num(after[1].plannedAmount)).toBe(600000);
    });

    it('responde 400 si no quedan meses futuros', async () => {
      // Mes anterior y mes en curso: ningún mes futuro.
      const prev = shiftMonth(curYear, curMonth, -1);
      const res = await createGoal({
        name: '[E2E-039] AC9 sin futuros',
        targetAmount: 400000,
        totalMonths: 2,
        startMonth: prev.month,
        startYear: prev.year,
      });
      expect(res.status).toBe(201);
      const out = await patch(
        `/api/v1/finances/savings/goals/${res.body.data.id}`,
        { targetAmount: 800000 },
      );
      expect(out.status).toBe(400);
    });

    it('responde 400 al tocar el calendario de una meta que no está activa', async () => {
      const res = await createGoal({
        name: '[E2E-039] AC9 cancelada',
        targetAmount: 300000,
        totalMonths: 3,
        startMonth: 1,
        startYear: curYear + 54,
      });
      const goalId = res.body.data.id;
      await post(`/api/v1/finances/savings/goals/${goalId}/cancel`).expect(201);
      const out = await patch(`/api/v1/finances/savings/goals/${goalId}`, {
        totalMonths: 4,
      });
      expect(out.status).toBe(400);
    });

    it('PATCH no acepta purchaseId ni status (whitelist)', async () => {
      const res = await createGoal({
        name: '[E2E-039] AC9 whitelist',
        totalMonths: 2,
        startMonth: 1,
        startYear: curYear + 54,
      });
      const goalId = res.body.data.id;
      await patch(`/api/v1/finances/savings/goals/${goalId}`, {
        status: 'completada',
      }).expect(400);
      await patch(`/api/v1/finances/savings/goals/${goalId}`, {
        purchaseId: RANDOM_UUID,
      }).expect(400);
    });
  });

  // ═══ AC-10 ════════════════════════════════════════════════════════════════
  describe('AC-10: aporte materializado — type, savingsMovement y savingsGoalId bloqueados', () => {
    const Y = curYear + 55;
    let goalId: string;
    let otherGoalId: string;
    let contribution: any;

    beforeAll(async () => {
      const a = await createGoal({
        name: '[E2E-039] AC10',
        totalMonths: 2,
        startMonth: 1,
        startYear: Y,
      });
      goalId = a.body.data.id;
      const b = await createGoal({
        name: '[E2E-039] AC10 otra',
        totalMonths: 1,
        startMonth: 8,
        startYear: Y,
      });
      otherGoalId = b.body.data.id;
      [contribution] = await contributionsOf(goalId);
    });

    const edit = (body: Record<string, unknown>) =>
      patch(`/api/v1/finances/expenses/${contribution.id}`, body);

    it('cambiar type responde 400', async () => {
      expect((await edit({ type: 'lujo' })).status).toBe(400);
    });

    it('cambiar savingsMovement responde 400', async () => {
      expect((await edit({ savingsMovement: 'retiro' })).status).toBe(400);
    });

    it('desvincular (savingsGoalId null) responde 400', async () => {
      expect((await edit({ savingsGoalId: null })).status).toBe(400);
    });

    it('moverlo a otra meta responde 400', async () => {
      expect((await edit({ savingsGoalId: otherGoalId })).status).toBe(400);
    });

    it('el monto planeado y la ejecución sí se editan', async () => {
      const planned = await edit({ plannedAmount: 123456 }).expect(200);
      expect(num(planned.body.data.plannedAmount)).toBe(123456);
      const executed = await edit({
        amount: 130000,
        date: dateIn(Y, 1, 8),
      }).expect(200);
      expect(num(executed.body.data.amount)).toBe(130000);
      expect(executed.body.data.executionStatus).toBe('settled');
      expect(executed.body.data.savingsGoal).toMatchObject({ id: goalId });
    });

    it('enviar los mismos valores (sin cambio real) no falla', async () => {
      const res = await edit({ type: 'ahorro', savingsMovement: 'aporte' });
      expect(res.status).toBe(200);
    });
  });

  // ═══ AC-11 ════════════════════════════════════════════════════════════════
  describe('AC-11: eliminar una meta', () => {
    it('desasocia aportes ≤ mes actual y retiros (pasan al fondo) y borra los aportes futuros', async () => {
      const res = await createGoal({
        name: '[E2E-039] AC11',
        targetAmount: 900000,
        totalMonths: 3,
        startMonth: curMonth,
        startYear: curYear,
      });
      const goalId = res.body.data.id;
      const [current, future1, future2] = await contributionsOf(goalId);
      await executeContribution(current.id, 300000).expect(200);
      const withdrawal = await createExpense({
        description: '[E2E-039] AC11 retiro',
        type: 'ahorro',
        savingsMovement: 'retiro',
        savingsGoalId: goalId,
        amount: 100000,
        date: todayStr,
      });
      const withdrawalId = withdrawal.body.data.id;

      const before = await summary();
      await api()
        .delete(`/api/v1/finances/savings/goals/${goalId}`)
        .set('Cookie', authCookies)
        .expect(204);

      // El aporte del mes actual y el retiro siguen existiendo, ahora sin meta.
      const keptContribution = await getExpense(current.id).expect(200);
      expect(keptContribution.body.data.savingsMovement).toBe('aporte');
      expect(keptContribution.body.data.savingsGoal ?? null).toBeNull();
      const keptWithdrawal = await getExpense(withdrawalId).expect(200);
      expect(keptWithdrawal.body.data.savingsMovement).toBe('retiro');
      expect(keptWithdrawal.body.data.savingsGoal ?? null).toBeNull();

      // Los aportes futuros desaparecen.
      await getExpense(future1.id).expect(404);
      await getExpense(future2.id).expect(404);
      // La meta ya no existe.
      await get(`/api/v1/finances/savings/goals/${goalId}`).expect(404);

      // El total no cambia; el saldo apartado pasa al fondo.
      const after = await summary();
      expect(num(after.totalBalance)).toBe(num(before.totalBalance));
      expect(num(before.earmarkedBalance) - num(after.earmarkedBalance)).toBe(
        200000,
      );
      expect(num(after.fund.balance) - num(before.fund.balance)).toBe(200000);
    });

    it('DELETE de una meta inexistente responde 404', async () => {
      await api()
        .delete(`/api/v1/finances/savings/goals/${RANDOM_UUID}`)
        .set('Cookie', authCookies)
        .expect(404);
    });
  });

  // ═══ AC-12 ════════════════════════════════════════════════════════════════
  describe('AC-12: registrar la compra de una meta', () => {
    let goalId: string;
    let purchase: any;
    let result: any;
    let contributions: any[];

    beforeAll(async () => {
      purchase = await createPurchase({ description: '[E2E-039] AC12 deseo' });
      const res = await createGoal({
        name: '[E2E-039] AC12',
        targetAmount: 900000,
        totalMonths: 3,
        startMonth: curMonth,
        startYear: curYear,
        purchaseId: purchase.id,
      });
      expect(res.status).toBe(201);
      goalId = res.body.data.id;
      contributions = await contributionsOf(goalId);
      await executeContribution(contributions[0].id, 300000).expect(200);
    });

    it('crea un retiro ejecutado vinculado, borra aportes sin ejecutar y completa la meta', async () => {
      const res = await post(
        `/api/v1/finances/savings/goals/${goalId}/purchase`,
        {
          amount: 800000,
          date: todayStr,
        },
      );
      expect(res.status).toBe(201);
      result = res.body.data;
      createdExpenseIds.push(result.expenseId);

      expect(result.goal.status).toBe('completada');
      expect(result).toHaveProperty('fundAdjustment');
      // Se conserva el aporte ejecutado del mes en curso; se borran los 2 futuros sin ejecutar.
      expect(result.contributionsRemoved).toBe(2);

      const expense = (await getExpense(result.expenseId).expect(200)).body
        .data;
      expect(expense.type).toBe('ahorro');
      expect(expense.savingsMovement).toBe('retiro');
      expect(num(expense.amount)).toBe(800000);
      expect(expense.date).toBe(todayStr);
      expect(expense.savingsGoal).toMatchObject({ id: goalId });

      await getExpense(contributions[1].id).expect(404);
      await getExpense(contributions[2].id).expect(404);
      await getExpense(contributions[0].id).expect(200);
    });

    it('el deseo vinculado pasa a comprado', async () => {
      const res = await get(`/api/v1/finances/purchases/${purchase.id}`).expect(
        200,
      );
      expect(res.body.data.status).toBe('comprado');
    });

    it('repetir la compra responde 400 y no crea un segundo retiro', async () => {
      const again = await post(
        `/api/v1/finances/savings/goals/${goalId}/purchase`,
        { amount: 800000, date: todayStr },
      );
      expect(again.status).toBe(400);
      const goal = await getGoal(goalId);
      const withdrawals = (goal.movements as any[]).filter(
        (m) => m.savingsMovement === 'retiro',
      );
      expect(withdrawals).toHaveLength(1);
    });

    it('borra también el aporte del mes en curso si no está ejecutado (D10) y funciona sin deseo', async () => {
      const res = await createGoal({
        name: '[E2E-039] AC12 sin ejecutar',
        targetAmount: 600000,
        totalMonths: 3,
        startMonth: curMonth,
        startYear: curYear,
      });
      const id = res.body.data.id;
      const purchaseRes = await post(
        `/api/v1/finances/savings/goals/${id}/purchase`,
        {
          amount: 500000,
          date: todayStr,
          description: '[E2E-039] Compra directa',
        },
      );
      expect(purchaseRes.status).toBe(201);
      createdExpenseIds.push(purchaseRes.body.data.expenseId);
      expect(purchaseRes.body.data.contributionsRemoved).toBe(3);
      expect(purchaseRes.body.data.goal.status).toBe('completada');
    });

    it('valida el body: amount > 0, date obligatoria; meta inexistente 404', async () => {
      const g = await createGoal({
        name: '[E2E-039] AC12 validación',
        totalMonths: 2,
        startMonth: 1,
        startYear: curYear + 56,
      });
      const id = g.body.data.id;
      expect(
        (
          await post(`/api/v1/finances/savings/goals/${id}/purchase`, {
            amount: 0,
            date: todayStr,
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await post(`/api/v1/finances/savings/goals/${id}/purchase`, {
            amount: 1000,
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await post(`/api/v1/finances/savings/goals/${RANDOM_UUID}/purchase`, {
            amount: 1000,
            date: todayStr,
          })
        ).status,
      ).toBe(404);
    });
  });

  // ═══ AC-13 ════════════════════════════════════════════════════════════════
  describe('AC-13: sobrante / faltante tras la compra ajusta el fondo (fundAdjustment)', () => {
    async function runPurchase(amount: number) {
      const res = await createGoal({
        name: `[E2E-039] AC13 ${amount}`,
        targetAmount: 900000,
        totalMonths: 3,
        startMonth: curMonth,
        startYear: curYear,
      });
      const goalId = res.body.data.id;
      const [first] = await contributionsOf(goalId);
      await executeContribution(first.id, 300000).expect(200);
      const before = await summary();
      const out = await post(
        `/api/v1/finances/savings/goals/${goalId}/purchase`,
        {
          amount,
          date: todayStr,
        },
      ).expect(201);
      createdExpenseIds.push(out.body.data.expenseId);
      const after = await summary();
      return { before, after, result: out.body.data };
    }

    it('con sobrante (saldo 300000, compra 250000) el fondo sube 50000', async () => {
      const { before, after, result } = await runPurchase(250000);
      expect(num(result.fundAdjustment)).toBe(50000);
      expect(num(after.fund.balance) - num(before.fund.balance)).toBe(50000);
      expect(num(after.totalBalance) - num(before.totalBalance)).toBe(-250000);
      expect(num(before.earmarkedBalance) - num(after.earmarkedBalance)).toBe(
        300000,
      );
    });

    it('con faltante (saldo 300000, compra 400000) el fondo baja 100000', async () => {
      const { before, after, result } = await runPurchase(400000);
      expect(num(result.fundAdjustment)).toBe(-100000);
      expect(num(after.fund.balance) - num(before.fund.balance)).toBe(-100000);
      expect(num(after.totalBalance) - num(before.totalBalance)).toBe(-400000);
    });

    it('el invariante total = fondo + apartado se mantiene tras la compra', async () => {
      const { after } = await runPurchase(300000);
      expect(
        round2(num(after.fund.balance) + num(after.earmarkedBalance)),
      ).toBeCloseTo(num(after.totalBalance), 2);
    });

    it('la meta completada expone su saldo final (sobrante positivo / faltante negativo)', async () => {
      const { result } = await runPurchase(350000);
      const goal = await getGoal(result.goal.id);
      expect(goal.status).toBe('completada');
      expect(num(goal.balance)).toBe(-50000);
    });
  });

  // ═══ AC-14 ════════════════════════════════════════════════════════════════
  describe('AC-14: cancelar una meta', () => {
    it('elimina los aportes sin ejecutar del mes actual en adelante y devuelve el saldo al fondo', async () => {
      const purchase = await createPurchase({
        description: '[E2E-039] AC14 deseo',
      });
      const res = await createGoal({
        name: '[E2E-039] AC14',
        targetAmount: 900000,
        totalMonths: 3,
        startMonth: curMonth,
        startYear: curYear,
        purchaseId: purchase.id,
      });
      const goalId = res.body.data.id;
      const [first, second, third] = await contributionsOf(goalId);
      await executeContribution(first.id, 200000).expect(200);

      const before = await summary();
      const cancel = await post(
        `/api/v1/finances/savings/goals/${goalId}/cancel`,
      );
      expect(cancel.status).toBe(201);
      expect(cancel.body.data.status).toBe('cancelada');

      await getExpense(first.id).expect(200); // ejecutado: se conserva
      await getExpense(second.id).expect(404);
      await getExpense(third.id).expect(404);

      const after = await summary();
      expect(num(after.totalBalance)).toBe(num(before.totalBalance));
      expect(num(before.earmarkedBalance) - num(after.earmarkedBalance)).toBe(
        200000,
      );
      expect(num(after.fund.balance) - num(before.fund.balance)).toBe(200000);

      // No toca el deseo vinculado.
      const p = await get(`/api/v1/finances/purchases/${purchase.id}`).expect(
        200,
      );
      expect(p.body.data.status).toBe('pendiente');
    });

    it('borra también el aporte del mes en curso si no está ejecutado (D10)', async () => {
      const res = await createGoal({
        name: '[E2E-039] AC14 sin ejecutar',
        targetAmount: 300000,
        totalMonths: 3,
        startMonth: curMonth,
        startYear: curYear,
      });
      const goalId = res.body.data.id;
      const contributions = await contributionsOf(goalId);
      await post(`/api/v1/finances/savings/goals/${goalId}/cancel`).expect(201);
      for (const c of contributions) {
        await getExpense(c.id).expect(404);
      }
    });

    it('los aportes no ejecutados de meses pasados se quedan como historial', async () => {
      const prev = shiftMonth(curYear, curMonth, -1);
      const res = await createGoal({
        name: '[E2E-039] AC14 historial',
        targetAmount: 300000,
        totalMonths: 3,
        startMonth: prev.month,
        startYear: prev.year,
      });
      const goalId = res.body.data.id;
      const [past, current, future] = await contributionsOf(goalId);
      await post(`/api/v1/finances/savings/goals/${goalId}/cancel`).expect(201);
      await getExpense(past.id).expect(200);
      await getExpense(current.id).expect(404);
      await getExpense(future.id).expect(404);
    });

    it('cancelar dos veces responde 400', async () => {
      const res = await createGoal({
        name: '[E2E-039] AC14 repetida',
        totalMonths: 2,
        startMonth: 1,
        startYear: curYear + 56,
      });
      const goalId = res.body.data.id;
      await post(`/api/v1/finances/savings/goals/${goalId}/cancel`).expect(201);
      expect(
        (await post(`/api/v1/finances/savings/goals/${goalId}/cancel`)).status,
      ).toBe(400);
    });

    it('un gasto no puede vincularse a una meta cancelada (400)', async () => {
      const res = await createGoal({
        name: '[E2E-039] AC14 vínculo',
        totalMonths: 2,
        startMonth: 1,
        startYear: curYear + 56,
      });
      const goalId = res.body.data.id;
      await post(`/api/v1/finances/savings/goals/${goalId}/cancel`).expect(201);
      const out = await createExpense({
        type: 'ahorro',
        savingsMovement: 'aporte',
        savingsGoalId: goalId,
        amount: 1000,
        date: dateIn(curYear + 56, 1),
      });
      expect(out.status).toBe(400);
    });
  });

  // ═══ AC-15 ════════════════════════════════════════════════════════════════
  describe('AC-15: crear una meta desde un deseo', () => {
    const Y = curYear + 57;

    it('con un deseo pendiente la meta queda vinculada y el detalle expone purchase {id, description, status}', async () => {
      const purchase = await createPurchase({
        description: '[E2E-039] AC15 deseo',
        estimatedPrice: 2000000,
      });
      const res = await createGoal({
        name: purchase.description,
        targetAmount: 2000000,
        totalMonths: 2,
        startMonth: 1,
        startYear: Y,
        purchaseId: purchase.id,
      });
      expect(res.status).toBe(201);
      const detail = await getGoal(res.body.data.id);
      expect(detail.purchase).toEqual({
        id: purchase.id,
        description: '[E2E-039] AC15 deseo',
        status: 'pendiente',
      });
    });

    it('un deseo con una meta activa responde 409 a una segunda meta', async () => {
      const purchase = await createPurchase({
        description: '[E2E-039] AC15 doble',
      });
      const first = await createGoal({
        totalMonths: 1,
        startMonth: 3,
        startYear: Y,
        purchaseId: purchase.id,
      });
      expect(first.status).toBe(201);
      const second = await createGoal({
        totalMonths: 1,
        startMonth: 4,
        startYear: Y,
        purchaseId: purchase.id,
      });
      expect(second.status).toBe(409);
    });

    it('tras cancelar la meta activa, el deseo puede tener otra', async () => {
      const purchase = await createPurchase({
        description: '[E2E-039] AC15 reuso',
      });
      const first = await createGoal({
        totalMonths: 1,
        startMonth: 5,
        startYear: Y,
        purchaseId: purchase.id,
      });
      await post(
        `/api/v1/finances/savings/goals/${first.body.data.id}/cancel`,
      ).expect(201);
      const second = await createGoal({
        totalMonths: 1,
        startMonth: 6,
        startYear: Y,
        purchaseId: purchase.id,
      });
      expect(second.status).toBe(201);
    });

    it('un deseo que no está pendiente responde 400', async () => {
      for (const status of ['comprado', 'descartado']) {
        const purchase = await createPurchase({
          description: `[E2E-039] AC15 ${status}`,
          status,
        });
        const res = await createGoal({
          totalMonths: 1,
          startMonth: 7,
          startYear: Y,
          purchaseId: purchase.id,
        });
        expect(res.status).toBe(400);
      }
    });

    it('un deseo inexistente responde 404 y un purchaseId inválido 400', async () => {
      const notFound = await createGoal({
        totalMonths: 1,
        startMonth: 8,
        startYear: Y,
        purchaseId: RANDOM_UUID,
      });
      expect(notFound.status).toBe(404);
      const invalid = await createGoal({
        totalMonths: 1,
        startMonth: 8,
        startYear: Y,
        purchaseId: 'no-es-uuid',
      });
      expect(invalid.status).toBe(400);
    });
  });

  // ═══ AC-16 ════════════════════════════════════════════════════════════════
  describe('AC-16: duplicar presupuesto y duplicar gasto', () => {
    const Y = curYear + 58;

    it('duplicar un presupuesto no copia los aportes de meta y conserva savingsMovement en los demás ahorros', async () => {
      const goalRes = await createGoal({
        name: '[E2E-039] AC16 meta',
        targetAmount: 600000,
        totalMonths: 2,
        startMonth: 1,
        startYear: Y,
      });
      expect(goalRes.status).toBe(201);
      const source = await findBudget(Y, 1);
      await createExpense({
        description: '[E2E-039] AC16 retiro suelto',
        type: 'ahorro',
        savingsMovement: 'retiro',
        plannedAmount: 100000,
        budgetId: source.id,
      });
      await createExpense({
        description: '[E2E-039] AC16 aporte suelto',
        type: 'ahorro',
        savingsMovement: 'aporte',
        plannedAmount: 50000,
        budgetId: source.id,
      });

      const dup = await post(
        `/api/v1/finances/budgets/${source.id}/duplicate`,
        {
          month: 6,
          year: Y,
        },
      ).expect(201);
      createdBudgetIds.push(dup.body.data.budget.id);

      const detail = (
        await get(`/api/v1/finances/budgets/${dup.body.data.budget.id}`).expect(
          200,
        )
      ).body.data;
      const descriptions = (detail.expenses as any[]).map((e) => e.description);
      expect(descriptions.some((d) => d.startsWith('Aporte '))).toBe(false);
      expect(
        (detail.expenses as any[]).every((e) => e.savingsGoal == null),
      ).toBe(true);
      const retiro = (detail.expenses as any[]).find(
        (e) => e.description === '[E2E-039] AC16 retiro suelto',
      );
      const aporte = (detail.expenses as any[]).find(
        (e) => e.description === '[E2E-039] AC16 aporte suelto',
      );
      expect(retiro.savingsMovement).toBe('retiro');
      expect(aporte.savingsMovement).toBe('aporte');
      expect(detail.savingsWithdrawals.count).toBe(1);
      // El origen conserva sus aportes de meta.
      expect(await contributionsOf(goalRes.body.data.id)).toHaveLength(2);
    });

    it('duplicar un gasto conserva savingsMovement pero no copia meta ni installmentNumber', async () => {
      const goalRes = await createGoal({
        name: '[E2E-039] AC16 gasto',
        totalMonths: 1,
        startMonth: 9,
        startYear: Y,
      });
      const goalId = goalRes.body.data.id;
      const withdrawal = await createExpense({
        description: '[E2E-039] AC16 retiro vinculado',
        type: 'ahorro',
        savingsMovement: 'retiro',
        savingsGoalId: goalId,
        amount: 30000,
        date: dateIn(Y, 9, 15),
      });
      expect(withdrawal.status).toBe(201);

      const dup = await post(
        `/api/v1/finances/expenses/${withdrawal.body.data.id}/duplicate`,
        { month: 10, year: Y },
      ).expect(201);
      createdExpenseIds.push(dup.body.data.id);
      expect(dup.body.data.savingsMovement).toBe('retiro');
      expect(dup.body.data.savingsGoal ?? null).toBeNull();
      expect(dup.body.data.installmentNumber ?? null).toBeNull();
    });

    it('duplicar un aporte materializado crea un aporte suelto sin vínculo', async () => {
      const goalRes = await createGoal({
        name: '[E2E-039] AC16 aporte',
        totalMonths: 1,
        startMonth: 11,
        startYear: Y,
      });
      const [c] = await contributionsOf(goalRes.body.data.id);
      const dup = await post(`/api/v1/finances/expenses/${c.id}/duplicate`, {
        month: 12,
        year: Y,
      }).expect(201);
      createdExpenseIds.push(dup.body.data.id);
      expect(dup.body.data.savingsMovement).toBe('aporte');
      expect(dup.body.data.savingsGoal ?? null).toBeNull();
      expect(dup.body.data.installmentNumber ?? null).toBeNull();
    });
  });

  // ═══ AC-17 ════════════════════════════════════════════════════════════════
  describe('AC-17: UI de ahorros', () => {
    it.todo(
      'Solo UI: se valida con los casos manuales TC-039-* de docs/testing/test-039-ahorros-y-metas.md (el frontend no tiene suite automatizada).',
    );
  });

  // ═══ Filtros de GET /finances/expenses (contrato de spec-039) ═════════════
  describe('Filtros type / savingsMovement / savingsGoalId en GET /finances/expenses', () => {
    const Y = curYear + 59;

    it('filtra por type, savingsMovement y savingsGoalId, combinables', async () => {
      const goalRes = await createGoal({
        name: '[E2E-039] Filtros',
        totalMonths: 2,
        startMonth: 1,
        startYear: Y,
      });
      const goalId = goalRes.body.data.id;
      const retiro = await createExpense({
        description: '[E2E-039] Filtros retiro',
        type: 'ahorro',
        savingsMovement: 'retiro',
        savingsGoalId: goalId,
        amount: 1000,
        date: dateIn(Y, 1, 12),
      });
      await createExpense({
        description: '[E2E-039] Filtros básico',
        type: 'basico',
        amount: 1000,
        date: dateIn(Y, 1, 12),
      });

      const byType = (
        await get(`/api/v1/finances/expenses?type=ahorro&limit=100`).expect(200)
      ).body.data as any[];
      expect(byType.every((e) => e.type === 'ahorro')).toBe(true);

      const byGoal = (
        await get(
          `/api/v1/finances/expenses?savingsGoalId=${goalId}&limit=100`,
        ).expect(200)
      ).body.data as any[];
      expect(byGoal.length).toBe(3); // 2 aportes + 1 retiro
      expect(byGoal.every((e) => e.savingsGoal?.id === goalId)).toBe(true);

      const combined = (
        await get(
          `/api/v1/finances/expenses?savingsGoalId=${goalId}&savingsMovement=retiro`,
        ).expect(200)
      ).body.data as any[];
      expect(combined.map((e) => e.id)).toEqual([retiro.body.data.id]);

      await get('/api/v1/finances/expenses?savingsMovement=x').expect(400);
      await get('/api/v1/finances/expenses?savingsGoalId=no-uuid').expect(400);
    });
  });

  // ═══ AC-18 (MCP) ══════════════════════════════════════════════════════════
  describe('AC-18: MCP todo-api — TC-MCP-039-001 … 026', () => {
    let rpcId = 1;
    const MY = curYear + 60; // año propio de esta sección

    async function rpc(method: string, params: Record<string, unknown>) {
      const res = await api()
        .post('/mcp')
        .set('Authorization', `Bearer ${TEST_MCP_API_KEY}`)
        .set('Accept', 'application/json, text/event-stream')
        .send({ jsonrpc: '2.0', id: rpcId++, method, params })
        .expect(200);
      return parseMcpSse(res.text);
    }
    const callTool = (name: string, args: Record<string, unknown>) =>
      rpc('tools/call', { name, arguments: args });

    function expectOk(r: any) {
      expect(r.error).toBeUndefined();
      expect(r.result?.isError).not.toBe(true);
    }
    function expectToolError(r: any) {
      expect(r.error !== undefined || r.result?.isError === true).toBe(true);
    }
    async function tool(name: string, args: Record<string, unknown>) {
      const r = await callTool(name, args);
      expectOk(r);
      return parseToolResult(r);
    }

    /** Registra una meta creada por MCP para limpieza (meta, aportes y presupuestos nuevos). */
    async function trackMcpGoal(
      goal: any,
      startYear: number,
      startMonth: number,
      n: number,
    ) {
      createdGoalIds.push(goal.id);
      await trackGoalMovements(goal.id);
      for (const m of monthsOf(startYear, startMonth, n)) {
        const b = await findBudget(m.year, m.month);
        if (
          b &&
          !createdBudgetIds.includes(b.id) &&
          /^Presupuesto /.test(b.name)
        ) {
          createdBudgetIds.push(b.id);
        }
      }
    }

    let goal004: any;
    let purchase005: any;
    let goal005: any;
    let loose009: any;

    it('TC-MCP-039-001: get_savings_summary devuelve el shape y cumple el invariante', async () => {
      const s = await tool('get_savings_summary', {});
      expect(s).toEqual(
        expect.objectContaining({
          fund: expect.anything(),
          earmarkedBalance: expect.anything(),
          totalBalance: expect.anything(),
          projectedTotalBalance: expect.anything(),
          activeGoalsCount: expect.anything(),
        }),
      );
      expect(round2(num(s.fund.balance) + num(s.earmarkedBalance))).toBeCloseTo(
        num(s.totalBalance),
        2,
      );
    });

    it('TC-MCP-039-002: update_savings_fund guarda el saldo y get_savings_summary lo refleja', async () => {
      const fund = await tool('update_savings_fund', {
        initialBalance: 500000,
        initialBalanceDate: '2026-12-01',
      });
      expect(num(fund.initialBalance)).toBe(500000);
      expect(fund.initialBalanceDate).toBe('2026-12-01');
      const s = await tool('get_savings_summary', {});
      expect(num(s.fund.initialBalance)).toBe(500000);
    });

    it('TC-MCP-039-003: update_savings_fund rechaza saldo negativo y {} sin cambiar el saldo', async () => {
      const before = await tool('get_savings_summary', {});
      expectToolError(
        await callTool('update_savings_fund', { initialBalance: -1 }),
      );
      expectToolError(await callTool('update_savings_fund', {}));
      const after = await tool('get_savings_summary', {});
      expect(num(after.fund.initialBalance)).toBe(
        num(before.fund.initialBalance),
      );
    });

    it('TC-MCP-039-004: create_savings_goal materializa 3 aportes que suman exactamente el objetivo', async () => {
      goal004 = await tool('create_savings_goal', {
        name: 'Viaje',
        targetAmount: 1000000,
        totalMonths: 3,
        startMonth: 1,
        startYear: MY,
      });
      await trackMcpGoal(goal004, MY, 1, 3);
      expect(goal004.status).toBe('activa');
      expect(num(goal004.progressPct)).toBe(0);

      const list = await tool('list_expenses', {
        savingsGoalId: goal004.id,
        limit: 100,
      });
      expect(list).toHaveLength(3);
      const sorted = [...list].sort((a: any, b: any) =>
        a.description.localeCompare(b.description),
      );
      expect(sorted.map((e: any) => e.description)).toEqual([
        'Aporte 1/3 — Viaje',
        'Aporte 2/3 — Viaje',
        'Aporte 3/3 — Viaje',
      ]);
      expect(sorted.map((e: any) => num(e.plannedAmount))).toEqual([
        333333.33, 333333.33, 333333.34,
      ]);
      for (const e of sorted) {
        expect(e.type).toBe('ahorro');
        expect(e.savingsMovement).toBe('aporte');
        expect(e.amount).toBeNull();
      }
    });

    it('TC-MCP-039-005: create_savings_goal con purchaseId (ok, 409, 400, 404)', async () => {
      const p = await createPurchase({ description: '[E2E-039] MCP deseo' });
      purchase005 = p;
      goal005 = await tool('create_savings_goal', {
        name: 'MCP con deseo',
        targetAmount: 600000,
        totalMonths: 2,
        startMonth: 5,
        startYear: MY,
        purchaseId: p.id,
      });
      await trackMcpGoal(goal005, MY, 5, 2);
      const detail = await tool('get_savings_goal', { id: goal005.id });
      expect(detail.purchase).toMatchObject({ id: p.id, status: 'pendiente' });

      expectToolError(
        await callTool('create_savings_goal', {
          name: 'Duplicada',
          targetAmount: 1000,
          totalMonths: 1,
          startMonth: 7,
          startYear: MY,
          purchaseId: p.id,
        }),
      );
      const bought = await createPurchase({
        description: '[E2E-039] MCP comprado',
        status: 'comprado',
      });
      expectToolError(
        await callTool('create_savings_goal', {
          name: 'Comprado',
          targetAmount: 1000,
          totalMonths: 1,
          startMonth: 7,
          startYear: MY,
          purchaseId: bought.id,
        }),
      );
      expectToolError(
        await callTool('create_savings_goal', {
          name: 'Inexistente',
          targetAmount: 1000,
          totalMonths: 1,
          startMonth: 7,
          startYear: MY,
          purchaseId: RANDOM_UUID,
        }),
      );
    });

    it('TC-MCP-039-006: create_savings_goal rechaza inputs inválidos y no crea nada', async () => {
      const base = {
        name: '[E2E-039] MCP inválida',
        targetAmount: 1000,
        totalMonths: 2,
        startMonth: 9,
        startYear: MY,
      };
      for (const bad of [
        { foo: 1 },
        { totalMonths: 0 },
        { totalMonths: 121 },
        { targetAmount: 0 },
      ]) {
        expectToolError(
          await callTool('create_savings_goal', { ...base, ...bad }),
        );
      }
      const goals = await tool('list_savings_goals', {});
      expect(
        (goals as any[]).some((g) => g.name === '[E2E-039] MCP inválida'),
      ).toBe(false);
    });

    it('TC-MCP-039-007: list_savings_goals filtra por estado y rechaza valores inválidos', async () => {
      const all = await tool('list_savings_goals', {});
      expect((all as any[]).some((g) => g.id === goal004.id)).toBe(true);
      const activas = await tool('list_savings_goals', { status: 'activa' });
      expect((activas as any[]).every((g) => g.status === 'activa')).toBe(true);
      expect((activas as any[]).some((g) => g.id === goal004.id)).toBe(true);
      const completadas = await tool('list_savings_goals', {
        status: 'completada',
      });
      expect(
        (completadas as any[]).every((g) => g.status === 'completada'),
      ).toBe(true);
      expect((completadas as any[]).some((g) => g.id === goal004.id)).toBe(
        false,
      );
      expect(all[0]).toEqual(
        expect.objectContaining({
          contributedAmount: expect.anything(),
          balance: expect.anything(),
          progressPct: expect.anything(),
        }),
      );
      expectToolError(await callTool('list_savings_goals', { status: 'x' }));
    });

    it('TC-MCP-039-008: get_savings_goal muestra los movimientos y se actualiza al ejecutar un aporte', async () => {
      const before = await tool('get_savings_goal', { id: goal004.id });
      expect(before.movements).toHaveLength(3);
      expect(num(before.balance)).toBe(0);

      const [first] = await contributionsOf(goal004.id);
      await tool('update_expense', {
        id: first.id,
        amount: 333333.33,
        date: dateIn(MY, 1, 5),
      });
      const after = await tool('get_savings_goal', { id: goal004.id });
      expect(num(after.contributedAmount)).toBe(333333.33);
      expect(num(after.balance)).toBe(333333.33);
      expect(after.contributionsExecuted).toBe(1);
      expect(after.nextContribution).not.toEqual(before.nextContribution);

      expectToolError(await callTool('get_savings_goal', { id: RANDOM_UUID }));
    });

    it('TC-MCP-039-009: create_expense ahorro sin savingsMovement asigna aporte', async () => {
      loose009 = await tool('create_expense', {
        description: '[E2E-039] MCP ahorro suelto',
        type: 'ahorro',
        amount: 100000,
        date: dateIn(MY, 12, 3),
      });
      createdExpenseIds.push(loose009.id);
      expect(loose009.savingsMovement).toBe('aporte');
    });

    it('TC-MCP-039-010: create_expense retiro vinculado baja el saldo de la meta', async () => {
      const before = await tool('get_savings_goal', { id: goal004.id });
      const w = await tool('create_expense', {
        description: '[E2E-039] MCP retiro vinculado',
        type: 'ahorro',
        savingsMovement: 'retiro',
        amount: 200000,
        date: dateIn(MY, 12, 4),
        savingsGoalId: goal004.id,
      });
      createdExpenseIds.push(w.id);
      expect(w.savingsGoal).toMatchObject({ id: goal004.id, name: 'Viaje' });
      const after = await tool('get_savings_goal', { id: goal004.id });
      expect(num(before.balance) - num(after.balance)).toBeCloseTo(200000, 2);
    });

    it('TC-MCP-039-011: create_expense con movimiento o meta en un tipo no ahorro falla', async () => {
      const dateStr = dateIn(MY, 12, 6);
      expectToolError(
        await callTool('create_expense', {
          description: '[E2E-039] MCP básico con movimiento',
          type: 'basico',
          savingsMovement: 'aporte',
          amount: 1000,
          date: dateStr,
        }),
      );
      expectToolError(
        await callTool('create_expense', {
          description: '[E2E-039] MCP básico con meta',
          type: 'basico',
          savingsGoalId: goal004.id,
          amount: 1000,
          date: dateStr,
        }),
      );
      const rows = (
        await get(
          `/api/v1/finances/expenses?year=${MY}&month=12&limit=100`,
        ).expect(200)
      ).body.data as any[];
      expect(
        rows.some((e) => e.description.startsWith('[E2E-039] MCP básico con')),
      ).toBe(false);
    });

    it('TC-MCP-039-013: update_expense sobre un aporte materializado — bloqueo T3 y ediciones permitidas', async () => {
      const [, second] = await contributionsOf(goal004.id);
      expectToolError(
        await callTool('update_expense', { id: second.id, type: 'lujo' }),
      );
      expectToolError(
        await callTool('update_expense', {
          id: second.id,
          savingsMovement: 'retiro',
        }),
      );
      expectToolError(
        await callTool('update_expense', {
          id: second.id,
          savingsGoalId: null,
        }),
      );
      const planned = await tool('update_expense', {
        id: second.id,
        plannedAmount: 123456,
      });
      expect(num(planned.plannedAmount)).toBe(123456);
      const executed = await tool('update_expense', {
        id: second.id,
        amount: 123456,
        date: dateIn(MY, 2, 5),
      });
      expect(num(executed.amount)).toBe(123456);
    });

    it('TC-MCP-039-014: update_expense limpia al cambiar de tipo y desvincula con savingsGoalId null', async () => {
      const toBasico = await tool('update_expense', {
        id: loose009.id,
        type: 'basico',
      });
      expect(toBasico.savingsMovement).toBeNull();
      expect(toBasico.savingsGoal ?? null).toBeNull();

      const linked = await tool('create_expense', {
        description: '[E2E-039] MCP retiro a desvincular',
        type: 'ahorro',
        savingsMovement: 'retiro',
        amount: 10000,
        date: dateIn(MY, 12, 8),
        savingsGoalId: goal004.id,
      });
      createdExpenseIds.push(linked.id);
      const before = await tool('get_savings_summary', {});
      const unlinked = await tool('update_expense', {
        id: linked.id,
        savingsGoalId: null,
      });
      expect(unlinked.savingsGoal ?? null).toBeNull();
      expect(unlinked.savingsMovement).toBe('retiro');
      const after = await tool('get_savings_summary', {});
      // El total no cambia; el saldo apartado sube 10000 y el del fondo baja 10000.
      expect(num(after.totalBalance)).toBe(num(before.totalBalance));
      expect(num(after.earmarkedBalance) - num(before.earmarkedBalance)).toBe(
        10000,
      );
    });

    it('TC-MCP-039-015: list_expenses filtra por type, savingsMovement y savingsGoalId', async () => {
      const byGoal = await tool('list_expenses', {
        savingsGoalId: goal004.id,
        limit: 100,
      });
      expect(byGoal.length).toBeGreaterThan(0);
      expect(byGoal.every((e: any) => e.savingsGoal?.id === goal004.id)).toBe(
        true,
      );

      const retiros = await tool('list_expenses', {
        savingsGoalId: goal004.id,
        savingsMovement: 'retiro',
        limit: 100,
      });
      expect(retiros.length).toBeGreaterThan(0);
      expect(retiros.every((e: any) => e.savingsMovement === 'retiro')).toBe(
        true,
      );

      const ahorros = await tool('list_expenses', {
        type: 'ahorro',
        year: MY,
        month: 12,
        limit: 100,
      });
      expect(ahorros.every((e: any) => e.type === 'ahorro')).toBe(true);
      expect(ahorros[0]).toHaveProperty('savingsMovement');
      expect(ahorros[0]).toHaveProperty('savingsGoal');

      expectToolError(
        await callTool('list_expenses', { savingsMovement: 'x' }),
      );
    });

    describe('presupuesto con retiros (016, 017)', () => {
      const SY = curYear + 61;
      let budget: any;
      let cardId: string;
      let plannedWithdrawalId: string;

      beforeAll(async () => {
        budget = await createBudget(SY, 3);
        const card = await post('/api/v1/finances/credit-cards', {
          name: '[E2E-039] Visa MCP',
          bank: 'Banco de pruebas',
          interestRate: 0.2,
          monthlyFee: 5000,
          totalLimit: 2000000,
          availableLimit: 1500000,
        }).expect(201);
        cardId = card.body.data.id;
        createdCardIds.push(cardId);
      });

      it('TC-MCP-039-016: get_monthly_expense_summary excluye el retiro de los totales y lo reporta en savingsWithdrawals', async () => {
        const a = await tool('create_expense', {
          description: '[E2E-039] MCP aporte plan',
          type: 'ahorro',
          savingsMovement: 'aporte',
          plannedAmount: 100000,
          budgetId: budget.id,
        });
        createdExpenseIds.push(a.id);
        const w = await tool('create_expense', {
          description: '[E2E-039] MCP retiro plan',
          type: 'ahorro',
          savingsMovement: 'retiro',
          plannedAmount: 300000,
          budgetId: budget.id,
        });
        createdExpenseIds.push(w.id);
        plannedWithdrawalId = w.id;

        const s = await tool('get_monthly_expense_summary', {
          year: SY,
          month: 3,
        });
        expect(num(s.plannedTotal)).toBe(100000);
        const ahorro = (s.byType as any[]).find((r) => r.type === 'ahorro');
        expect(num(ahorro.planned)).toBe(100000);
        expect(s.savingsWithdrawals).toEqual({
          planned: 300000,
          executed: 0,
          pending: 300000,
          count: 1,
        });
      });

      it('TC-MCP-039-017: get_budget incluye la fila del retiro sin sumarla; ejecutarlo no cambia executedTotal; con tarjeta aparece en cardTotals', async () => {
        const before = await tool('get_budget', { id: budget.id });
        expect(
          (before.expenses as any[]).some((e) => e.id === plannedWithdrawalId),
        ).toBe(true);
        expect(num(before.plannedTotal)).toBe(100000);

        await tool('update_expense', {
          id: plannedWithdrawalId,
          amount: 280000,
          date: dateIn(SY, 3, 10),
        });
        const withCard = await tool('create_expense', {
          description: '[E2E-039] MCP retiro con tarjeta',
          type: 'ahorro',
          savingsMovement: 'retiro',
          amount: 50000,
          date: dateIn(SY, 3, 12),
          budgetId: budget.id,
          creditCardId: cardId,
        });
        createdExpenseIds.push(withCard.id);

        const after = await tool('get_budget', { id: budget.id });
        expect(num(after.executedTotal)).toBe(0);
        expect(num(after.savingsWithdrawals.executed)).toBe(330000);
        expect(after.savingsWithdrawals.count).toBe(2);

        const s = await tool('get_monthly_expense_summary', {
          year: SY,
          month: 3,
        });
        const row = (s.cardTotals as any[]).find(
          (r) => r.creditCardId === cardId,
        );
        expect(num(row?.executed)).toBe(50000);
      });

      it('TC-MCP-039-023: duplicate_budget no copia aportes de meta y conserva el retiro suelto', async () => {
        const g = await tool('create_savings_goal', {
          name: 'MCP dup',
          targetAmount: 200000,
          totalMonths: 1,
          startMonth: 3,
          startYear: SY,
        });
        createdGoalIds.push(g.id);
        await trackGoalMovements(g.id);

        const dup = await tool('duplicate_budget', {
          sourceBudgetId: budget.id,
          month: 8,
          year: SY,
        });
        createdBudgetIds.push(dup.budget.id);
        const detail = await tool('get_budget', { id: dup.budget.id });
        const rows = detail.expenses as any[];
        expect(rows.some((e) => e.description.startsWith('Aporte '))).toBe(
          false,
        );
        const retiro = rows.find(
          (e) => e.description === '[E2E-039] MCP retiro plan',
        );
        expect(retiro.savingsMovement).toBe('retiro');
        expect(retiro.savingsGoal ?? null).toBeNull();
      });

      it('TC-MCP-039-024: duplicate_expense conserva savingsMovement y no copia la meta', async () => {
        const linked = await tool('create_expense', {
          description: '[E2E-039] MCP retiro a duplicar',
          type: 'ahorro',
          savingsMovement: 'retiro',
          amount: 15000,
          date: dateIn(SY, 5, 5),
          savingsGoalId: goal004.id,
        });
        createdExpenseIds.push(linked.id);
        const copy = await tool('duplicate_expense', {
          expenseId: linked.id,
          month: 6,
          year: SY,
        });
        createdExpenseIds.push(copy.id);
        expect(copy.savingsMovement).toBe('retiro');
        expect(copy.savingsGoal ?? null).toBeNull();
      });
    });

    it('TC-MCP-039-018: update_savings_goal redistribuye los aportes futuros y propaga el nombre', async () => {
      // Mes en curso + 2 futuros; se ejecuta el aporte del mes en curso.
      const g = await tool('create_savings_goal', {
        name: 'MCP redistribuir',
        targetAmount: 900000,
        totalMonths: 3,
        startMonth: curMonth,
        startYear: curYear,
      });
      await trackMcpGoal(g, curYear, curMonth, 3);
      const [first] = await contributionsOf(g.id);
      await tool('update_expense', {
        id: first.id,
        amount: 300000,
        date: todayStr,
      });

      await tool('update_savings_goal', { id: g.id, targetAmount: 1500000 });
      const after = await contributionsOf(g.id);
      expect(after.map((c) => num(c.plannedAmount))).toEqual([
        300000, 600000, 600000,
      ]);
      expect(round2(after.reduce((a, c) => a + num(c.plannedAmount), 0))).toBe(
        1500000,
      );
      expect(num(after[0].amount)).toBe(300000);

      await tool('update_savings_goal', { id: g.id, name: 'Viaje 2027' });
      const renamed = await contributionsOf(g.id);
      expect(renamed.every((c) => c.description.endsWith('— Viaje 2027'))).toBe(
        true,
      );

      expectToolError(
        await callTool('update_savings_goal', { id: RANDOM_UUID, name: 'x' }),
      );
    });

    it('TC-MCP-039-019: update_savings_goal falla sin meses futuros o sobre una meta completada', async () => {
      const prev = shiftMonth(curYear, curMonth, -1);
      const g = await tool('create_savings_goal', {
        name: 'MCP sin futuros',
        targetAmount: 200000,
        totalMonths: 2,
        startMonth: prev.month,
        startYear: prev.year,
      });
      await trackMcpGoal(g, prev.year, prev.month, 2);
      expectToolError(
        await callTool('update_savings_goal', {
          id: g.id,
          targetAmount: 400000,
        }),
      );

      const done = await tool('create_savings_goal', {
        name: 'MCP completada',
        targetAmount: 100000,
        totalMonths: 1,
        startMonth: 2,
        startYear: MY + 1,
      });
      await trackMcpGoal(done, MY + 1, 2, 1);
      const bought = await tool('purchase_savings_goal', {
        id: done.id,
        amount: 100000,
        date: todayStr,
      });
      createdExpenseIds.push(bought.expenseId);
      expectToolError(
        await callTool('update_savings_goal', { id: done.id, totalMonths: 4 }),
      );
    });

    it('TC-MCP-039-020: purchase_savings_goal registra el retiro, completa la meta, marca el deseo y ajusta el fondo', async () => {
      const goalBefore = await tool('get_savings_goal', { id: goal005.id });
      const summaryBefore = await tool('get_savings_summary', {});

      const out = await tool('purchase_savings_goal', {
        id: goal005.id,
        amount: 150000,
        date: todayStr,
      });
      createdExpenseIds.push(out.expenseId);
      expect(out).toEqual(
        expect.objectContaining({
          goal: expect.anything(),
          expenseId: expect.anything(),
          contributionsRemoved: expect.anything(),
          fundAdjustment: expect.anything(),
        }),
      );
      expect(out.goal.status).toBe('completada');
      expect(out.contributionsRemoved).toBe(2);
      expect(num(out.fundAdjustment)).toBe(num(goalBefore.balance) - 150000);

      const expense = await tool('get_expense', { id: out.expenseId });
      expect(expense.savingsMovement).toBe('retiro');
      expect(expense.savingsGoal).toMatchObject({ id: goal005.id });
      expect(expense.amount).not.toBeNull();

      const p = await get(
        `/api/v1/finances/purchases/${purchase005.id}`,
      ).expect(200);
      expect(p.body.data.status).toBe('comprado');

      const summaryAfter = await tool('get_savings_summary', {});
      expect(
        num(summaryAfter.fund.balance) - num(summaryBefore.fund.balance),
      ).toBe(num(out.fundAdjustment));
    });

    it('TC-MCP-039-012: create_expense con una meta completada/cancelada falla', async () => {
      // goal005 quedó completada en TC-MCP-039-020.
      expectToolError(
        await callTool('create_expense', {
          description: '[E2E-039] MCP a meta completada',
          type: 'ahorro',
          savingsMovement: 'aporte',
          savingsGoalId: goal005.id,
          amount: 1000,
          date: dateIn(MY, 12, 9),
        }),
      );
    });

    it('TC-MCP-039-021: purchase_savings_goal repetida o con amount 0 falla sin duplicar el retiro', async () => {
      expectToolError(
        await callTool('purchase_savings_goal', {
          id: goal005.id,
          amount: 150000,
          date: todayStr,
        }),
      );
      const g = await tool('create_savings_goal', {
        name: 'MCP amount 0',
        targetAmount: 100000,
        totalMonths: 1,
        startMonth: 4,
        startYear: MY + 1,
      });
      await trackMcpGoal(g, MY + 1, 4, 1);
      expectToolError(
        await callTool('purchase_savings_goal', {
          id: g.id,
          amount: 0,
          date: todayStr,
        }),
      );
      const detail = await tool('get_savings_goal', { id: goal005.id });
      expect(
        (detail.movements as any[]).filter(
          (m) => m.savingsMovement === 'retiro',
        ),
      ).toHaveLength(1);
    });

    it('TC-MCP-039-022: cancel_savings_goal elimina los aportes sin ejecutar, devuelve el saldo al fondo y no toca el deseo', async () => {
      const p = await createPurchase({
        description: '[E2E-039] MCP cancel deseo',
      });
      const g = await tool('create_savings_goal', {
        name: 'MCP cancelar',
        targetAmount: 900000,
        totalMonths: 3,
        startMonth: 6,
        startYear: MY + 1,
        purchaseId: p.id,
      });
      await trackMcpGoal(g, MY + 1, 6, 3);
      const [first, second, third] = await contributionsOf(g.id);
      await tool('update_expense', {
        id: first.id,
        amount: 300000,
        date: dateIn(MY + 1, 6, 5),
      });

      const before = await tool('get_savings_summary', {});
      const cancelled = await tool('cancel_savings_goal', { id: g.id });
      expect(cancelled.status).toBe('cancelada');
      await getExpense(second.id).expect(404);
      await getExpense(third.id).expect(404);
      await getExpense(first.id).expect(200);

      const after = await tool('get_savings_summary', {});
      expect(num(after.totalBalance)).toBe(num(before.totalBalance));
      expect(num(after.fund.balance) - num(before.fund.balance)).toBe(300000);

      const purchase = await get(`/api/v1/finances/purchases/${p.id}`).expect(
        200,
      );
      expect(purchase.body.data.status).toBe('pendiente');

      expectToolError(await callTool('cancel_savings_goal', { id: g.id }));
    });

    it('TC-MCP-039-025: tools/list expone las 8 tools nuevas, no expone delete_savings_goal y amplía los inputs de gastos', async () => {
      const list = await rpc('tools/list', {});
      const tools = list.result.tools as any[];
      const names = tools.map((t) => t.name);
      for (const n of [
        'get_savings_summary',
        'update_savings_fund',
        'list_savings_goals',
        'get_savings_goal',
        'create_savings_goal',
        'update_savings_goal',
        'purchase_savings_goal',
        'cancel_savings_goal',
      ]) {
        expect(names).toContain(n);
      }
      expect(names).not.toContain('delete_savings_goal');

      const props = (n: string) =>
        Object.keys(tools.find((t) => t.name === n).inputSchema.properties);
      expect(props('create_expense')).toEqual(
        expect.arrayContaining(['savingsMovement', 'savingsGoalId']),
      );
      expect(props('update_expense')).toEqual(
        expect.arrayContaining(['savingsMovement', 'savingsGoalId']),
      );
      expect(props('list_expenses')).toEqual(
        expect.arrayContaining(['type', 'savingsMovement', 'savingsGoalId']),
      );
    });

    it('TC-MCP-039-026: paridad MCP / REST en get_savings_summary y list_savings_goals', async () => {
      const mcpSummary = await tool('get_savings_summary', {});
      const restSummary = await summary();
      expect(mcpSummary).toEqual(restSummary);

      const mcpGoals = await tool('list_savings_goals', {});
      const restGoals = (
        await get('/api/v1/finances/savings/goals').expect(200)
      ).body.data;
      expect(mcpGoals).toEqual(restGoals);
    });
  });
});
