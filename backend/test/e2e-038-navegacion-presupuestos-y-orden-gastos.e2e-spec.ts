// spec-038 — Navegación entre presupuestos y orden de gastos por fecha de pago.
//
// Redactado en modo test-first, ANTES de la implementación: se espera que
// este archivo esté en rojo hasta que spec-038 se implemente (columna
// `expenses.paymentDate`, DTOs, orden en `BudgetsService.findOne()`,
// `previousBudget`/`nextBudget`, desplazamiento en ambos `duplicate` y
// schemas Zod del MCP). Hoy `paymentDate` se rechaza con 400
// (`forbidNonWhitelisted`) y `findOne()` no ordena ni devuelve vecinos.
//
// Aislamiento: los presupuestos se crean en años lejanos (actual + 39…41),
// únicos para esta suite, para no chocar con el índice único (month, year) ni
// con otras suites (spec-037 usa +30/+31). Todo lo creado se elimina en
// `afterAll` (gastos antes que presupuestos).
//
// Nota sobre vecinos: el "anterior" del primer presupuesto de la suite puede
// ser un presupuesto real (años actuales), así que ahí solo se verifica que
// sea estrictamente anterior. El extremo `null` se verifica con el "siguiente"
// del último presupuesto de la suite.
//
// AC-5/AC-6 (UI) son solo manuales (test-038). AC-8 (filas existentes con
// paymentDate null) se verifica en el ensayo de la migración, no aquí.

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

describe('spec-038 — Navegación entre presupuestos y orden de gastos (e2e)', () => {
  let app: INestApplication<App>;
  let authCookies: string[];
  const createdExpenseIds: string[] = [];
  const createdBudgetIds: string[] = [];

  const currentYear = new Date().getFullYear();
  const DUPLICATE_TARGET_YEAR = currentYear + 39;
  const YEAR_A = currentYear + 40;
  const YEAR_B = currentYear + 41;
  const pad = (n: number) => String(n).padStart(2, '0');
  const dateIn = (year: number, month: number, day = 10) =>
    `${year}-${pad(month)}-${pad(day)}`;
  const lastDayOf = (year: number, month: number) =>
    new Date(year, month, 0).getDate();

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
  });

  afterAll(async () => {
    for (const id of [...createdExpenseIds].reverse()) {
      await request(app.getHttpServer())
        .delete(`/api/v1/finances/expenses/${id}`)
        .set('Cookie', authCookies);
    }
    for (const id of [...createdBudgetIds].reverse()) {
      await request(app.getHttpServer())
        .delete(`/api/v1/finances/budgets/${id}`)
        .set('Cookie', authCookies);
    }
    if (app) {
      await app.close();
    }
  });

  function api() {
    return request(app.getHttpServer());
  }

  async function createBudget(month: number, year: number) {
    const response = await api()
      .post('/api/v1/finances/budgets')
      .set('Cookie', authCookies)
      .send({ name: `[E2E-038] Presupuesto ${month}/${year}`, month, year })
      .expect(201);
    createdBudgetIds.push(response.body.data.id);
    return response.body.data;
  }

  async function createExpense(body: Record<string, unknown>) {
    const response = await api()
      .post('/api/v1/finances/expenses')
      .set('Cookie', authCookies)
      .send({
        description: '[E2E-038] Gasto de prueba',
        type: 'basico',
        ...body,
      });
    if (response.status === 201 && response.body?.data?.id) {
      createdExpenseIds.push(response.body.data.id);
    }
    return response;
  }

  async function getBudget(id: string) {
    const response = await api()
      .get(`/api/v1/finances/budgets/${id}`)
      .set('Cookie', authCookies)
      .expect(200);
    return response.body.data;
  }

  // ─── AC-1: paymentDate en create / update ─────────────────────────────────
  describe('AC-1: paymentDate en POST y PATCH de gastos', () => {
    let budget: any;

    beforeAll(async () => {
      budget = await createBudget(1, YEAR_B + 1);
    });

    it('crea un gasto planeado con paymentDate y conserva executionStatus planned', async () => {
      const response = await createExpense({
        description: '[E2E-038] Arriendo',
        plannedAmount: 2000000,
        budgetId: budget.id,
        paymentDate: dateIn(YEAR_B + 1, 1, 5),
      });
      expect(response.status).toBe(201);
      expect(response.body.data.paymentDate).toBe(dateIn(YEAR_B + 1, 1, 5));
      expect(response.body.data.executionStatus).toBe('planned');
      expect(response.body.data.amount).toBeNull();
      expect(response.body.data.date).toBeNull();
    });

    it('PATCH cambia paymentDate y PATCH con null la borra', async () => {
      const created = await createExpense({
        description: '[E2E-038] Internet',
        plannedAmount: 90000,
        budgetId: budget.id,
        paymentDate: dateIn(YEAR_B + 1, 1, 10),
      });
      expect(created.status).toBe(201);
      const id = created.body.data.id;

      const changed = await api()
        .patch(`/api/v1/finances/expenses/${id}`)
        .set('Cookie', authCookies)
        .send({ paymentDate: dateIn(YEAR_B + 1, 1, 15) })
        .expect(200);
      expect(changed.body.data.paymentDate).toBe(dateIn(YEAR_B + 1, 1, 15));

      const cleared = await api()
        .patch(`/api/v1/finances/expenses/${id}`)
        .set('Cookie', authCookies)
        .send({ paymentDate: null })
        .expect(200);
      expect(cleared.body.data.paymentDate).toBeNull();
      expect(cleared.body.data.plannedAmount).not.toBeNull();
    });

    it('un PATCH que no envía paymentDate no la borra', async () => {
      const created = await createExpense({
        description: '[E2E-038] Gimnasio',
        plannedAmount: 150000,
        budgetId: budget.id,
        paymentDate: dateIn(YEAR_B + 1, 1, 20),
      });
      const id = created.body.data.id;

      const updated = await api()
        .patch(`/api/v1/finances/expenses/${id}`)
        .set('Cookie', authCookies)
        .send({ amount: 150000, date: dateIn(YEAR_B + 1, 1, 21) })
        .expect(200);
      expect(updated.body.data.paymentDate).toBe(dateIn(YEAR_B + 1, 1, 20));
      expect(updated.body.data.executionStatus).toBe('settled');
    });

    it('rechaza una paymentDate inválida con 400', async () => {
      const response = await createExpense({
        description: '[E2E-038] Fecha inválida',
        plannedAmount: 1000,
        budgetId: budget.id,
        paymentDate: 'no-es-fecha',
      });
      expect(response.status).toBe(400);
    });

    it('un gasto sin paymentDate la devuelve en null', async () => {
      const response = await createExpense({
        description: '[E2E-038] Sin fecha de pago',
        plannedAmount: 1000,
        budgetId: budget.id,
      });
      expect(response.status).toBe(201);
      expect(response.body.data.paymentDate).toBeNull();
    });
  });

  // ─── AC-2: orden en GET /budgets/:id ──────────────────────────────────────
  describe('AC-2: GET /finances/budgets/:id devuelve los gastos ordenados', () => {
    it('aplica la regla de orden del spec (ejemplo completo)', async () => {
      const budget = await createBudget(5, YEAR_B + 1);
      const d = (day: number) => dateIn(YEAR_B + 1, 5, day);

      // Creados en un orden distinto al esperado; createdAt sigue este orden.
      const seed = [
        {
          description: '[E2E-038] Gimnasio',
          plannedAmount: 150000,
          paymentDate: d(20),
        },
        { description: '[E2E-038] Mercado', plannedAmount: 600000 },
        { description: '[E2E-038] Uber', amount: 30000, date: d(10) },
        { description: '[E2E-038] Regalos', plannedAmount: 200000 },
        {
          description: '[E2E-038] Internet',
          plannedAmount: 90000,
          paymentDate: d(10),
        },
        {
          description: '[E2E-038] Arriendo',
          plannedAmount: 2000000,
          amount: 2000000,
          date: d(28), // D4: ejecutado tarde, pero ordena por paymentDate
          paymentDate: d(5),
        },
      ];
      for (const body of seed) {
        const response = await createExpense({ ...body, budgetId: budget.id });
        expect(response.status).toBe(201);
      }

      const detail = await getBudget(budget.id);
      expect(
        detail.expenses.map((e: { description: string }) => e.description),
      ).toEqual([
        '[E2E-038] Mercado',
        '[E2E-038] Regalos',
        '[E2E-038] Arriendo',
        '[E2E-038] Internet',
        '[E2E-038] Uber',
        '[E2E-038] Gimnasio',
      ]);
    });
  });

  // ─── AC-3: previousBudget / nextBudget ────────────────────────────────────
  describe('AC-3: vecinos del presupuesto', () => {
    let march: any;
    let july: any;
    let december: any;
    let nextYearFeb: any;

    beforeAll(async () => {
      // Meses vacíos entre medio (4–6, 8–11, enero de YEAR_B) a propósito.
      march = await createBudget(3, YEAR_A);
      july = await createBudget(7, YEAR_A);
      december = await createBudget(12, YEAR_A);
      nextYearFeb = await createBudget(2, YEAR_B);
    });

    const neighbor = (b: any) => ({
      id: b.id,
      name: b.name,
      month: b.month,
      year: b.year,
    });

    it('salta meses sin presupuesto en ambas direcciones', async () => {
      const detail = await getBudget(july.id);
      expect(detail.previousBudget).toEqual(neighbor(march));
      expect(detail.nextBudget).toEqual(neighbor(december));
    });

    it('cruza de año (diciembre → febrero del año siguiente)', async () => {
      const detail = await getBudget(december.id);
      expect(detail.previousBudget).toEqual(neighbor(july));
      expect(detail.nextBudget).toEqual(neighbor(nextYearFeb));

      const feb = await getBudget(nextYearFeb.id);
      expect(feb.previousBudget).toEqual(neighbor(december));
    });

    it('el anterior del primero de la suite es estrictamente anterior', async () => {
      const detail = await getBudget(march.id);
      const prev = detail.previousBudget;
      if (prev !== null) {
        expect(prev.year * 12 + prev.month).toBeLessThan(YEAR_A * 12 + 3);
      }
    });

    it('devuelve null como siguiente del último presupuesto', async () => {
      const last = await createBudget(12, YEAR_B + 2);
      const detail = await getBudget(last.id);
      expect(detail.nextBudget).toBeNull();
      expect(detail.previousBudget).not.toBeNull();
    });
  });

  // ─── AC-4: duplicate desplaza paymentDate ─────────────────────────────────
  describe('AC-4: duplicate desplaza paymentDate', () => {
    it('duplicate de presupuesto copia paymentDate al mes destino con recorte', async () => {
      const source = await createBudget(1, YEAR_A);
      await createExpense({
        description: '[E2E-038] Plan fin de mes',
        plannedAmount: 50000,
        budgetId: source.id,
        paymentDate: dateIn(YEAR_A, 1, 31),
      });
      await createExpense({
        description: '[E2E-038] Plan sin fecha de pago',
        plannedAmount: 10000,
        budgetId: source.id,
      });

      const response = await api()
        .post(`/api/v1/finances/budgets/${source.id}/duplicate`)
        .set('Cookie', authCookies)
        .send({ month: 2, year: DUPLICATE_TARGET_YEAR })
        .expect(201);
      const target = response.body.data.budget;
      createdBudgetIds.push(target.id);

      const detail = await getBudget(target.id);
      const withDate = detail.expenses.find(
        (e: { description: string }) =>
          e.description === '[E2E-038] Plan fin de mes',
      );
      const withoutDate = detail.expenses.find(
        (e: { description: string }) =>
          e.description === '[E2E-038] Plan sin fecha de pago',
      );
      expect(withDate.paymentDate).toBe(
        dateIn(DUPLICATE_TARGET_YEAR, 2, lastDayOf(DUPLICATE_TARGET_YEAR, 2)),
      );
      expect(withoutDate.paymentDate).toBeNull();
      // La regla de "solo el plan" de spec-035 se mantiene.
      expect(withDate.amount).toBeNull();
      expect(withDate.date).toBeNull();
    });

    it('duplicate de gasto individual desplaza paymentDate', async () => {
      const created = await createExpense({
        description: '[E2E-038] Gasto a duplicar',
        amount: 40000,
        date: dateIn(YEAR_A, 8, 30),
        paymentDate: dateIn(YEAR_A, 8, 29),
      });
      expect(created.status).toBe(201);

      const response = await api()
        .post(`/api/v1/finances/expenses/${created.body.data.id}/duplicate`)
        .set('Cookie', authCookies)
        .send({ month: 9, year: YEAR_A })
        .expect(201);
      createdExpenseIds.push(response.body.data.id);

      expect(response.body.data.paymentDate).toBe(dateIn(YEAR_A, 9, 29));
      expect(response.body.data.date).toBe(dateIn(YEAR_A, 9, 30));
    });
  });

  // ─── AC-7: MCP ────────────────────────────────────────────────────────────
  describe('AC-7: paymentDate y vecinos vía MCP', () => {
    let rpcId = 1;

    async function callTool(name: string, args: Record<string, unknown>) {
      const res = await api()
        .post('/mcp')
        .set('Authorization', `Bearer ${TEST_MCP_API_KEY}`)
        .set('Accept', 'application/json, text/event-stream')
        .send({
          jsonrpc: '2.0',
          id: rpcId++,
          method: 'tools/call',
          params: { name, arguments: args },
        })
        .expect(200);
      return parseMcpSse(res.text);
    }

    function expectOk(rpc: any) {
      expect(rpc.error).toBeUndefined();
      expect(rpc.result?.isError).not.toBe(true);
    }

    it('create_expense con paymentDate y update_expense con null', async () => {
      const budget = await createBudget(6, YEAR_B + 1);

      const createdRpc = await callTool('create_expense', {
        description: '[E2E-038] Gasto MCP',
        type: 'basico',
        plannedAmount: 70000,
        budgetId: budget.id,
        paymentDate: dateIn(YEAR_B + 1, 6, 12),
      });
      expectOk(createdRpc);
      const created = parseToolResult(createdRpc);
      createdExpenseIds.push(created.id);
      expect(created.paymentDate).toBe(dateIn(YEAR_B + 1, 6, 12));

      const updatedRpc = await callTool('update_expense', {
        id: created.id,
        paymentDate: null,
      });
      expectOk(updatedRpc);
      expect(parseToolResult(updatedRpc).paymentDate).toBeNull();
    });

    it('get_budget devuelve gastos ordenados y previousBudget/nextBudget', async () => {
      const budget = await createBudget(10, YEAR_B + 1);
      await createExpense({
        description: '[E2E-038] MCP día 20',
        plannedAmount: 1000,
        budgetId: budget.id,
        paymentDate: dateIn(YEAR_B + 1, 10, 20),
      });
      await createExpense({
        description: '[E2E-038] MCP sin fecha',
        plannedAmount: 1000,
        budgetId: budget.id,
      });

      const rpc = await callTool('get_budget', { id: budget.id });
      expectOk(rpc);
      const detail = parseToolResult(rpc);
      expect(
        detail.expenses.map((e: { description: string }) => e.description),
      ).toEqual(['[E2E-038] MCP sin fecha', '[E2E-038] MCP día 20']);
      expect(detail).toHaveProperty('previousBudget');
      expect(detail).toHaveProperty('nextBudget');
      expect(detail.previousBudget).not.toBeNull();
    });
  });
});
