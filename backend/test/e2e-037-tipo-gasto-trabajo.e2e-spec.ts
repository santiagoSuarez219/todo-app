// spec-037 — Tipo de gasto `trabajo`.
//
// Redactado en modo test-first, ANTES de la implementación: se espera que
// este archivo esté en rojo hasta que spec-037 se implemente (valor
// `trabajo` en ExpenseType, migración del enum nativo y schemas Zod del MCP).
// Hoy `type: 'trabajo'` se rechaza con 400 (REST) / -32602 (MCP).
//
// Aislamiento: los presupuestos se crean en años lejanos (actual + 30/31),
// únicos para esta suite, para no chocar con el índice único (month, year) ni
// con datos de otras suites en paralelo. Todo lo creado se elimina en
// `afterAll` (gastos antes que presupuestos).
//
// AC-7 (UI) es solo manual (test-037). AC-8 (filas existentes no cambian de
// tipo) se verifica en el ensayo de la migración, no aquí.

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

describe('spec-037 — Tipo de gasto trabajo (e2e)', () => {
  let app: INestApplication<App>;
  let authCookies: string[];
  const createdExpenseIds: string[] = [];
  const createdBudgetIds: string[] = [];

  const currentYear = new Date().getFullYear();
  const ISOLATED_YEAR = currentYear + 30;
  const DUPLICATE_TARGET_YEAR = currentYear + 31;
  const pad = (n: number) => String(n).padStart(2, '0');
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

  async function createBudget(month: number, year = ISOLATED_YEAR) {
    const response = await api()
      .post('/api/v1/finances/budgets')
      .set('Cookie', authCookies)
      .send({ name: `[E2E-037] Presupuesto ${month}/${year}`, month, year })
      .expect(201);
    createdBudgetIds.push(response.body.data.id);
    return response.body.data;
  }

  async function createExpense(body: Record<string, unknown>) {
    const response = await api()
      .post('/api/v1/finances/expenses')
      .set('Cookie', authCookies)
      .send({ description: '[E2E-037] Gasto de prueba', ...body });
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

  async function getMonthlySummary(year: number, month: number) {
    const response = await api()
      .get('/api/v1/finances/budgets/monthly-summary')
      .query({ year, month })
      .set('Cookie', authCookies)
      .expect(200);
    return response.body.data;
  }

  function byTypeEntry(byType: Array<{ type: string }>, type: string): any {
    return byType.find((entry) => entry.type === type);
  }

  // ─── AC-1: crear con type trabajo ─────────────────────────────────────────
  describe('AC-1: crear gastos con type trabajo', () => {
    it('crea un gasto ejecutado (amount + date) con type trabajo', async () => {
      const response = await createExpense({
        description: '[E2E-037] Suscripción Claude',
        type: 'trabajo',
        amount: 90000,
        date: dateIn(ISOLATED_YEAR, 1),
      });
      expect(response.status).toBe(201);
      expect(response.body.data.type).toBe('trabajo');

      const fetched = await api()
        .get(`/api/v1/finances/expenses/${response.body.data.id}`)
        .set('Cookie', authCookies)
        .expect(200);
      expect(fetched.body.data.type).toBe('trabajo');
    });

    it('crea un gasto planeado en un presupuesto con type trabajo', async () => {
      const budget = await createBudget(2);
      const response = await createExpense({
        description: '[E2E-037] Vercel planeado',
        type: 'trabajo',
        plannedAmount: 80000,
        budgetId: budget.id,
      });
      expect(response.status).toBe(201);
      expect(response.body.data.type).toBe('trabajo');
      expect(response.body.data.executionStatus).toBe('planned');
    });
  });

  // ─── AC-2: cambiar tipo a trabajo y de vuelta ─────────────────────────────
  describe('AC-2: PATCH del tipo hacia y desde trabajo', () => {
    it('basico → trabajo → lujo', async () => {
      const created = await createExpense({
        description: '[E2E-037] Tiquete de viaje',
        type: 'basico',
        amount: 450000,
        date: dateIn(ISOLATED_YEAR, 3),
      });
      expect(created.status).toBe(201);
      const id = created.body.data.id;

      const toTrabajo = await api()
        .patch(`/api/v1/finances/expenses/${id}`)
        .set('Cookie', authCookies)
        .send({ type: 'trabajo' });
      expect(toTrabajo.status).toBe(200);
      expect(toTrabajo.body.data.type).toBe('trabajo');

      const toLujo = await api()
        .patch(`/api/v1/finances/expenses/${id}`)
        .set('Cookie', authCookies)
        .send({ type: 'lujo' });
      expect(toLujo.status).toBe(200);
      expect(toLujo.body.data.type).toBe('lujo');
    });
  });

  // ─── AC-3: valor inválido ─────────────────────────────────────────────────
  describe('AC-3: un tipo fuera del enum sigue rechazándose', () => {
    it('type "trabajos" ⇒ 400, mencionando type', async () => {
      const response = await createExpense({
        type: 'trabajos',
        amount: 1000,
        date: dateIn(ISOLATED_YEAR, 4),
      });
      expect(response.status).toBe(400);
      expect(JSON.stringify(response.body.message)).toMatch(/type/);
    });

    it('control: "trabajo" no da 400 (evita que AC-3 pase en vacío)', async () => {
      const response = await createExpense({
        type: 'trabajo',
        amount: 1000,
        date: dateIn(ISOLATED_YEAR, 4),
      });
      expect(response.status).toBe(201);
    });
  });

  // ─── AC-4: desglose byType y totales ──────────────────────────────────────
  describe('AC-4: trabajo aparece en byType y suma en los totales', () => {
    it('monthly-summary y detalle del presupuesto incluyen trabajo con sus montos', async () => {
      const month = 5;
      const budget = await createBudget(month);

      // Planeado y ejecutado en la misma fila.
      const plannedAndExecuted = await createExpense({
        description: '[E2E-037] Claude (plan + ejecución)',
        type: 'trabajo',
        plannedAmount: 100000,
        amount: 95000,
        date: dateIn(ISOLATED_YEAR, month),
        budgetId: budget.id,
      });
      expect(plannedAndExecuted.status).toBe(201);

      // Solo planeado.
      const plannedOnly = await createExpense({
        description: '[E2E-037] Viaje de trabajo (plan)',
        type: 'trabajo',
        plannedAmount: 300000,
        budgetId: budget.id,
      });
      expect(plannedOnly.status).toBe(201);

      // Un gasto de otro tipo, para comprobar que no se mezclan.
      const basico = await createExpense({
        description: '[E2E-037] Mercado',
        type: 'basico',
        plannedAmount: 200000,
        budgetId: budget.id,
      });
      expect(basico.status).toBe(201);

      const summary = await getMonthlySummary(ISOLATED_YEAR, month);
      const trabajo = byTypeEntry(summary.byType, 'trabajo');
      expect(trabajo).toBeDefined();
      expect(Number(trabajo.planned)).toBe(400000);
      expect(Number(trabajo.executed)).toBe(95000);
      expect(Number(byTypeEntry(summary.byType, 'basico').planned)).toBe(
        200000,
      );

      // Suma en los totales como cualquier otro tipo (el año aislado solo
      // contiene los gastos de esta prueba en este mes).
      expect(Number(summary.plannedTotal)).toBe(600000);
      expect(Number(summary.executedTotal)).toBe(95000);

      const detail = await getBudget(budget.id);
      const detailTrabajo = byTypeEntry(detail.byType, 'trabajo');
      expect(detailTrabajo).toBeDefined();
      expect(Number(detailTrabajo.planned)).toBe(400000);
      expect(Number(detailTrabajo.executed)).toBe(95000);
    });
  });

  // ─── AC-5: duplicación conserva el tipo ───────────────────────────────────
  describe('AC-5: duplicar conserva type trabajo', () => {
    it('POST /expenses/:id/duplicate conserva trabajo', async () => {
      const created = await createExpense({
        description: '[E2E-037] Suscripción a duplicar',
        type: 'trabajo',
        amount: 70000,
        date: dateIn(ISOLATED_YEAR, 6),
      });
      expect(created.status).toBe(201);

      const duplicated = await api()
        .post(`/api/v1/finances/expenses/${created.body.data.id}/duplicate`)
        .set('Cookie', authCookies)
        .send({ month: 7, year: ISOLATED_YEAR })
        .expect(201);
      createdExpenseIds.push(duplicated.body.data.id);
      expect(duplicated.body.data.type).toBe('trabajo');
    });

    it('POST /budgets/:id/duplicate conserva trabajo en el plan copiado', async () => {
      const month = 8;
      const source = await createBudget(month);
      const planned = await createExpense({
        description: '[E2E-037] Vercel (plan a duplicar)',
        type: 'trabajo',
        plannedAmount: 80000,
        budgetId: source.id,
      });
      expect(planned.status).toBe(201);

      const duplicated = await api()
        .post(`/api/v1/finances/budgets/${source.id}/duplicate`)
        .set('Cookie', authCookies)
        .send({ month, year: DUPLICATE_TARGET_YEAR })
        .expect(201);
      const targetId = duplicated.body.data.budget.id;
      createdBudgetIds.push(targetId);

      const target = await getBudget(targetId);
      for (const expense of target.expenses ?? []) {
        createdExpenseIds.push(expense.id);
      }
      const copy = (target.expenses ?? []).find(
        (e: { description: string }) =>
          e.description === '[E2E-037] Vercel (plan a duplicar)',
      );
      expect(copy).toBeDefined();
      expect(copy.type).toBe('trabajo');
    });
  });

  // ─── AC-6: MCP ────────────────────────────────────────────────────────────
  describe('AC-6: create_expense / update_expense aceptan trabajo (MCP)', () => {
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

    /** Invalid args surface either as a JSON-RPC error (-32602) or as a tool
     * result with `isError`, depending on the SDK version. */
    function expectRejected(rpc: any) {
      const code = rpc.error?.code;
      expect(code === -32602 || rpc.result?.isError === true).toBe(true);
    }

    it('create_expense con type trabajo y update_expense hacia trabajo', async () => {
      const createdRpc = await callTool('create_expense', {
        description: '[E2E-037] Gasto MCP',
        type: 'trabajo',
        amount: 50000,
        date: dateIn(ISOLATED_YEAR, 9),
      });
      expect(createdRpc.error).toBeUndefined();
      expect(createdRpc.result?.isError).not.toBe(true);
      const created = parseToolResult(createdRpc);
      createdExpenseIds.push(created.id);
      expect(created.type).toBe('trabajo');

      const otherRpc = await callTool('create_expense', {
        description: '[E2E-037] Gasto MCP básico',
        type: 'basico',
        amount: 20000,
        date: dateIn(ISOLATED_YEAR, 9),
      });
      const other = parseToolResult(otherRpc);
      createdExpenseIds.push(other.id);

      const updatedRpc = await callTool('update_expense', {
        id: other.id,
        type: 'trabajo',
      });
      expect(updatedRpc.error).toBeUndefined();
      expect(updatedRpc.result?.isError).not.toBe(true);
      expect(parseToolResult(updatedRpc).type).toBe('trabajo');
    });

    it('create_expense con un tipo inválido se rechaza', async () => {
      const rpc = await callTool('create_expense', {
        description: '[E2E-037] Gasto MCP inválido',
        type: 'trabajos',
        amount: 1000,
        date: dateIn(ISOLATED_YEAR, 9),
      });
      expectRejected(rpc);
    });
  });
});
