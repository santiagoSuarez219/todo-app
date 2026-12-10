// spec-041 — Vehículos: trayectos, calculadora de costo y precios variables.
//
// Redactado en modo test-first (@tester), ANTES de la implementación: se espera
// que estos casos fallen (rojo) contra el código actual por COMPORTAMIENTO
// (404 en `/vehicles`, `/fuel-prices`; `POST /finances/expenses` rechaza
// `vehicleId` por `forbidNonWhitelisted`, etc.).
//
// Cobertura (un `describe` por criterio de aceptación de backend):
//   AC-1  CRUD de vehículo, defaults 15/60, archivar, validaciones 400.
//   AC-2  PUT /fuel-prices/:fuelType crea/actualiza; lo usan los vehículos del tipo.
//   AC-3  CRUD del catálogo; wearCostPerKm = 60; sub-recurso ajeno -> 404.
//   AC-4  trip-estimate con el ejemplo canónico; no persiste.
//   AC-5  trip-estimate: sin duración, clamp, catálogo vacío, sin precio, override, km <= 0.
//   AC-6  Trayecto: snapshot + costos, sin Expense sin extras, 400 sin precio / inactivo.
//   AC-7  Snapshot inmutable ante cambios de precio; PATCH recalcula con snapshot o precios actuales.
//   AC-8  Peajes + parqueadero -> un Expense; a 0 o borrar el trayecto lo borra.
//   AC-9  Tanqueo -> Expense ejecutado + actualización de fuel_prices por fecha.
//   AC-10 Odómetro inconsistente con otras fechas -> 400.
//   AC-11 Rendimiento real L1/P/L2 = null/null/50.
//   AC-12 Mantenimiento realizado -> Expense; updateCatalogPrice.
//   AC-13 Propagación de edición al Expense; borrar el Expense/presupuesto -> expenseId null.
//   AC-14 Expense.vehicleId (POST/PATCH/filtro/ahorro/duplicados).
//   AC-15 Resumen mensual por vehículo sin doble conteo.
//   AC-16 Borrar un vehículo: cascada de registros; sus Expense quedan con vehicleId null.
//
// NO cubiertos aquí:
//   AC-17, AC-18 -> UI, casos TC-041-* del manual.
//   AC-19 (MCP) -> casos TC-MCP-041-* del manual.
//   Migración / enum compartido `fuel_type_enum` -> `migration:generate` sin diff
//   (Fase 1) y ensayo en rama de Neon.
//
// Aislamiento:
//   * Fechas en 2033, 2034 y 2035 (sin datos reales). En `beforeAll` se toma la
//     foto de los presupuestos de esos años; en `afterAll` se borran todos los
//     NUEVOS (incluidos los auto-creados), que arrastran sus gastos en cascada.
//     Los vehículos creados se borran por id; las deudas por id.
//   * `fuel_prices` es GLOBAL por tipo y no tiene endpoint de borrado. En
//     `beforeAll` se guarda la fila previa de cada tipo (corriente/extra/diesel)
//     y en `afterAll` se restaura EXACTA (precio, fecha, source) o se elimina si
//     no existía. Esa restauración y la precondición "tipo sin precio" de
//     AC-5/AC-6 usan SQL directo sobre `fuel_prices` (único acceso a BD de este
//     archivo), porque no hay API para ello. Ojo: si el proceso se interrumpe
//     antes de `afterAll`, los precios de corriente/extra/diesel quedan con los
//     valores de la prueba; corregirlos desde la UI (`/vehicles`, precios).
//   * Los casos usan `diesel` como combustible por defecto (el menos probable
//     en el entorno real); `extra` es el tipo "sin precio"; `corriente` solo en AC-2.
//
// Contratos (spec-041, "Contratos precisados"): trip-estimate y PUT /fuel-prices
// responden 200; POST de creación 201; DELETE 204; decimales como number;
// sub-recurso ajeno -> 404; query de resumen inválida -> 400. `trip-estimate`
// devuelve `gallons` (el trayecto persistido, `gallonsEstimated`) más
// `fuelPricePerGallon` y `fuelPriceSource` ('current' | 'override' | null).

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
const ID_FAKE = '00000000-0000-4000-8000-000000000000';
const FUEL_TYPES = ['corriente', 'extra', 'diesel'] as const;

describe('spec-041 — Vehículos, trayectos y costos (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let authCookies: string[];

  const SWEEP_YEARS = [2033, 2034, 2035];
  const createdVehicleIds: string[] = [];
  const createdDebtIds: string[] = [];
  const preexistingBudgetIds = new Set<string>();
  let fuelPriceSnapshot: Array<Record<string, unknown>> = [];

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
    // Foto de `fuel_prices` (global por tipo). Sin tabla (rojo) -> foto vacía.
    try {
      fuelPriceSnapshot = await dataSource.query(
        `SELECT * FROM "fuel_prices" WHERE "fuelType"::text = ANY($1)`,
        [FUEL_TYPES as unknown as string[]],
      );
    } catch {
      fuelPriceSnapshot = [];
    }
  });

  afterAll(async () => {
    if (!app) return;
    const del = (path: string) =>
      request(app.getHttpServer()).delete(path).set('Cookie', authCookies);

    for (const id of [...createdVehicleIds].reverse()) {
      await del(`/api/v1/vehicles/${id}`);
    }
    for (const id of [...createdDebtIds].reverse()) {
      await del(`/api/v1/finances/debts/${id}`);
    }
    // Presupuestos nuevos (creados por las pruebas o auto-creados por el backend).
    for (const year of SWEEP_YEARS) {
      for (const b of await budgetsOfYear(year)) {
        if (!preexistingBudgetIds.has(b.id)) {
          await del(`/api/v1/finances/budgets/${b.id}`);
        }
      }
    }
    await restoreFuelPrices();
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
  const put = (path: string, body: Record<string, unknown>) =>
    api().put(path).set('Cookie', authCookies).send(body);
  const del = (path: string) =>
    api().delete(path).set('Cookie', authCookies);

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
  function getExpense(id: string) {
    return get(`/api/v1/finances/expenses/${id}`);
  }

  /** Restaura `fuel_prices` a la foto de `beforeAll` (SQL directo; ver encabezado). */
  async function restoreFuelPrices() {
    try {
      for (const type of FUEL_TYPES) {
        const prev = fuelPriceSnapshot.find((r) => r.fuelType === type);
        if (prev) {
          await dataSource.query(
            `UPDATE "fuel_prices"
                SET "pricePerGallon" = $2, "effectiveDate" = $3, "source" = $4
              WHERE "fuelType"::text = $1`,
            [type, prev.pricePerGallon, prev.effectiveDate, prev.source],
          );
        } else {
          await dataSource.query(
            `DELETE FROM "fuel_prices" WHERE "fuelType"::text = $1`,
            [type],
          );
        }
      }
    } catch {
      // Tabla inexistente (el módulo aún no está implementado): nada que restaurar.
    }
  }

  /** Precondición "tipo sin precio" (no hay endpoint de borrado). */
  async function clearFuelPrice(type: string) {
    await dataSource.query(
      `DELETE FROM "fuel_prices" WHERE "fuelType"::text = $1`,
      [type],
    );
  }

  async function setFuelPrice(
    type: string,
    pricePerGallon: number,
    effectiveDate = '2033-01-01',
  ) {
    const res = await put(`/api/v1/fuel-prices/${type}`, {
      pricePerGallon,
      effectiveDate,
    });
    expect(res.status).toBe(200);
    return res.body.data;
  }

  async function getFuelPrices(): Promise<any[]> {
    const res = await get('/api/v1/fuel-prices').expect(200);
    return res.body.data as any[];
  }
  async function fuelPriceOf(type: string) {
    return (await getFuelPrices()).find((p) => p.fuelType === type);
  }

  async function createVehicle(body: Record<string, unknown> = {}) {
    const res = await post('/api/v1/vehicles', {
      name: '[E2E-041] Vehículo',
      fuelType: 'diesel',
      cityKmPerGallon: 30,
      highwayKmPerGallon: 50,
      ...body,
    });
    if (res.status === 201 && res.body?.data?.id) {
      createdVehicleIds.push(res.body.data.id);
    }
    return res;
  }
  /** Crea un vehículo y exige 201. */
  async function mustCreateVehicle(body: Record<string, unknown> = {}) {
    const res = await createVehicle(body);
    expect(res.status).toBe(201);
    return res.body.data;
  }

  function createItem(vehicleId: string, body: Record<string, unknown>) {
    return post(`/api/v1/vehicles/${vehicleId}/maintenance-items`, {
      name: '[E2E-041] Ítem',
      intervalKm: 10000,
      price: 200000,
      ...body,
    });
  }
  /** Catálogo del spec: aceite 200.000/10.000 + llantas 1.600.000/40.000 = 60 COP/km. */
  async function seedCatalog(vehicleId: string) {
    const aceite = await createItem(vehicleId, {
      name: 'Aceite',
      price: 200000,
      intervalKm: 10000,
    }).expect(201);
    const llantas = await createItem(vehicleId, {
      name: 'Llantas',
      price: 1600000,
      intervalKm: 40000,
    }).expect(201);
    return { aceite: aceite.body.data, llantas: llantas.body.data };
  }

  const createTrip = (vehicleId: string, body: Record<string, unknown>) =>
    post(`/api/v1/vehicles/${vehicleId}/trips`, {
      date: dateIn(2033, 5, 10),
      description: '[E2E-041] Trayecto',
      distanceKm: 30,
      durationMinutes: 60,
      ...body,
    });
  const createRefuel = (vehicleId: string, body: Record<string, unknown>) =>
    post(`/api/v1/vehicles/${vehicleId}/refuels`, {
      date: dateIn(2034, 3, 10),
      odometer: 5000,
      gallons: 10,
      totalAmount: 120000,
      isFullTank: true,
      ...body,
    });
  const createRecord = (vehicleId: string, body: Record<string, unknown>) =>
    post(`/api/v1/vehicles/${vehicleId}/maintenance-records`, {
      date: dateIn(2034, 8, 10),
      description: '[E2E-041] Mantenimiento',
      amount: 250000,
      ...body,
    });
  const estimate = (vehicleId: string, body: Record<string, unknown>) =>
    post(`/api/v1/vehicles/${vehicleId}/trip-estimate`, body);

  async function vehicleFromList(id: string) {
    const res = await get('/api/v1/vehicles?includeInactive=true').expect(200);
    return (res.body.data as any[]).find((v) => v.id === id);
  }
  async function expensesOfVehicle(vehicleId: string): Promise<any[]> {
    const res = await get(
      `/api/v1/finances/expenses?vehicleId=${vehicleId}&limit=100`,
    ).expect(200);
    return res.body.data as any[];
  }
  async function tripsOf(vehicleId: string): Promise<any[]> {
    const res = await get(`/api/v1/vehicles/${vehicleId}/trips?limit=100`).expect(
      200,
    );
    return res.body.data as any[];
  }
  async function refuelsOf(vehicleId: string): Promise<any[]> {
    const res = await get(
      `/api/v1/vehicles/${vehicleId}/refuels?limit=100`,
    ).expect(200);
    return res.body.data as any[];
  }

  // ═══ AC-1 ═════════════════════════════════════════════════════════════════
  describe('AC-1: CRUD de vehículo, defaults 15/60, archivar y validaciones', () => {
    it('crea con combustible, dos rendimientos y umbrales por defecto 15/60', async () => {
      const res = await createVehicle({ plate: 'E2E041' });
      expect(res.status).toBe(201);
      const v = res.body.data;
      expect(v.id).toBeTruthy();
      expect(v.fuelType).toBe('diesel');
      expect(num(v.cityKmPerGallon)).toBe(30);
      expect(num(v.highwayKmPerGallon)).toBe(50);
      expect(num(v.congestionSpeedKmh)).toBe(15);
      expect(num(v.freeFlowSpeedKmh)).toBe(60);
      expect(v.isActive).toBe(true);
    });

    it('crea con umbrales personalizados y GET /:id lo devuelve', async () => {
      const v = await mustCreateVehicle({
        congestionSpeedKmh: 20,
        freeFlowSpeedKmh: 80,
        initialOdometer: 1500,
        notes: 'nota',
      });
      const res = await get(`/api/v1/vehicles/${v.id}`).expect(200);
      expect(num(res.body.data.congestionSpeedKmh)).toBe(20);
      expect(num(res.body.data.freeFlowSpeedKmh)).toBe(80);
      expect(res.body.data.initialOdometer).toBe(1500);
    });

    it('edita (PATCH) nombre y rendimientos', async () => {
      const v = await mustCreateVehicle();
      const res = await patch(`/api/v1/vehicles/${v.id}`, {
        name: '[E2E-041] Renombrado',
        cityKmPerGallon: 28,
      }).expect(200);
      expect(res.body.data.name).toBe('[E2E-041] Renombrado');
      expect(num(res.body.data.cityKmPerGallon)).toBe(28);
    });

    it('archiva con isActive=false: sale de la lista por defecto y vuelve con includeInactive=true', async () => {
      const v = await mustCreateVehicle();
      await patch(`/api/v1/vehicles/${v.id}`, { isActive: false }).expect(200);

      const def = await get('/api/v1/vehicles').expect(200);
      expect((def.body.data as any[]).some((x) => x.id === v.id)).toBe(false);

      const all = await get('/api/v1/vehicles?includeInactive=true').expect(200);
      expect((all.body.data as any[]).some((x) => x.id === v.id)).toBe(true);
    });

    it('la lista expone los derivados currentOdometer, wearCostPerKm, currentFuelPrice y realKmPerGallon', async () => {
      const v = await mustCreateVehicle();
      const row = await vehicleFromList(v.id);
      for (const key of [
        'currentOdometer',
        'wearCostPerKm',
        'currentFuelPrice',
        'realKmPerGallon',
      ]) {
        expect(row).toHaveProperty(key);
      }
    });

    it('borra un vehículo (DELETE) y luego responde 404', async () => {
      const v = await mustCreateVehicle();
      const d = await del(`/api/v1/vehicles/${v.id}`);
      expect(d.status).toBe(204);
      await get(`/api/v1/vehicles/${v.id}`).expect(404);
    });

    it.each([
      ['freeFlowSpeedKmh igual a congestionSpeedKmh', { congestionSpeedKmh: 40, freeFlowSpeedKmh: 40 }],
      ['freeFlowSpeedKmh menor que congestionSpeedKmh', { congestionSpeedKmh: 40, freeFlowSpeedKmh: 30 }],
      ['cityKmPerGallon = 0', { cityKmPerGallon: 0 }],
      ['highwayKmPerGallon = 0', { highwayKmPerGallon: 0 }],
      ['cityKmPerGallon negativo', { cityKmPerGallon: -5 }],
      ['fuelType inválido', { fuelType: 'gasolina' }],
      ['sin name', { name: undefined }],
    ])('POST rechaza (400): %s', async (_label, body) => {
      const res = await createVehicle(body as Record<string, unknown>);
      expect(res.status).toBe(400);
    });

    it('PATCH que deja freeFlowSpeedKmh <= congestionSpeedKmh -> 400', async () => {
      const v = await mustCreateVehicle(); // 15 / 60
      const res = await patch(`/api/v1/vehicles/${v.id}`, {
        freeFlowSpeedKmh: 10,
      });
      expect(res.status).toBe(400);
    });

    it('PATCH con rendimiento <= 0 -> 400', async () => {
      const v = await mustCreateVehicle();
      const res = await patch(`/api/v1/vehicles/${v.id}`, {
        highwayKmPerGallon: 0,
      });
      expect(res.status).toBe(400);
    });

    it('PATCH acepta null en plate, initialOdometer, debtId y notes', async () => {
      const v = await mustCreateVehicle({
        plate: 'E2E041',
        initialOdometer: 100,
        notes: 'x',
      });
      const res = await patch(`/api/v1/vehicles/${v.id}`, {
        plate: null,
        initialOdometer: null,
        debtId: null,
        notes: null,
      }).expect(200);
      expect(res.body.data.plate ?? null).toBeNull();
      expect(res.body.data.initialOdometer ?? null).toBeNull();
      expect(res.body.data.notes ?? null).toBeNull();
    });

    it.each(['name', 'fuelType', 'cityKmPerGallon', 'congestionSpeedKmh'])(
      'PATCH con null en %s -> 400',
      async (field) => {
        const v = await mustCreateVehicle();
        const res = await patch(`/api/v1/vehicles/${v.id}`, { [field]: null });
        expect(res.status).toBe(400);
      },
    );

    it('GET de un vehículo inexistente -> 404', async () => {
      await get(`/api/v1/vehicles/${ID_FAKE}`).expect(404);
    });
  });

  // ═══ AC-2 ═════════════════════════════════════════════════════════════════
  describe('AC-2: precios de combustible por tipo, compartidos entre vehículos', () => {
    it('PUT /fuel-prices/corriente crea o actualiza el precio (una fila por tipo)', async () => {
      await setFuelPrice('corriente', 15000, '2033-01-01');
      let row = await fuelPriceOf('corriente');
      expect(num(row.pricePerGallon)).toBe(15000);
      expect(row.source).toBe('manual');

      await setFuelPrice('corriente', 15500, '2033-02-01');
      const rows = (await getFuelPrices()).filter(
        (p) => p.fuelType === 'corriente',
      );
      expect(rows).toHaveLength(1);
      row = rows[0];
      expect(num(row.pricePerGallon)).toBe(15500);
      expect(String(row.effectiveDate).slice(0, 10)).toBe('2033-02-01');
    });

    it('todos los vehículos de corriente usan el precio vigente', async () => {
      await setFuelPrice('corriente', 15500, '2033-02-01');
      const a = await mustCreateVehicle({ fuelType: 'corriente' });
      const b = await mustCreateVehicle({ fuelType: 'corriente' });
      expect(num((await vehicleFromList(a.id)).currentFuelPrice)).toBe(15500);
      expect(num((await vehicleFromList(b.id)).currentFuelPrice)).toBe(15500);

      // y la calculadora lo aplica a cada uno
      const e = await estimate(a.id, { distanceKm: 30, durationMinutes: null });
      expect(e.status).toBe(200);
      expect(num(e.body.data.fuelCost)).toBeCloseTo(15500, 2); // 1 gal (Ec 30)

      await setFuelPrice('corriente', 16000, '2033-03-01');
      expect(num((await vehicleFromList(b.id)).currentFuelPrice)).toBe(16000);
    });

    it('sin effectiveDate usa una fecha por defecto (no falla)', async () => {
      const res = await put('/api/v1/fuel-prices/corriente', {
        pricePerGallon: 15750,
      });
      expect(res.status).toBe(200);
      const row = await fuelPriceOf('corriente');
      expect(num(row.pricePerGallon)).toBe(15750);
      expect(row.effectiveDate).toBeTruthy();
    });

    it.each([
      ['pricePerGallon = 0', 'corriente', { pricePerGallon: 0 }],
      ['pricePerGallon negativo', 'corriente', { pricePerGallon: -1 }],
      ['tipo inválido', 'gasolina', { pricePerGallon: 15000 }],
    ])('rechaza (400): %s', async (_l, type, body) => {
      const res = await put(`/api/v1/fuel-prices/${type}`, body);
      expect(res.status).toBe(400);
    });
  });

  // ═══ AC-3 ═════════════════════════════════════════════════════════════════
  describe('AC-3: catálogo de mantenimiento y wearCostPerKm', () => {
    it('aceite 200.000/10.000 km + llantas 1.600.000/40.000 km -> wearCostPerKm = 60', async () => {
      const v = await mustCreateVehicle();
      await seedCatalog(v.id);
      expect(num((await vehicleFromList(v.id)).wearCostPerKm)).toBe(60);
    });

    it('CRUD: crea, lista, edita precio y borra un ítem', async () => {
      const v = await mustCreateVehicle();
      const created = await createItem(v.id, {
        name: 'Filtro',
        price: 50000,
        intervalKm: 5000,
      });
      expect(created.status).toBe(201);
      const itemId = created.body.data.id;
      expect(created.body.data.isActive).toBe(true);

      const list = await get(`/api/v1/vehicles/${v.id}/maintenance-items`).expect(200);
      expect((list.body.data as any[]).map((i) => i.id)).toContain(itemId);

      const upd = await patch(
        `/api/v1/vehicles/${v.id}/maintenance-items/${itemId}`,
        { price: 60000 },
      ).expect(200);
      expect(num(upd.body.data.price)).toBe(60000);
      expect(num((await vehicleFromList(v.id)).wearCostPerKm)).toBe(12);

      const d = await del(`/api/v1/vehicles/${v.id}/maintenance-items/${itemId}`);
      expect(d.status).toBe(204);
      const after = await get(`/api/v1/vehicles/${v.id}/maintenance-items`).expect(200);
      expect((after.body.data as any[]).map((i) => i.id)).not.toContain(itemId);
    });

    it('un ítem inactivo no suma al desgaste por km', async () => {
      const v = await mustCreateVehicle();
      const { llantas } = await seedCatalog(v.id);
      await patch(`/api/v1/vehicles/${v.id}/maintenance-items/${llantas.id}`, {
        isActive: false,
      }).expect(200);
      expect(num((await vehicleFromList(v.id)).wearCostPerKm)).toBe(20);
    });

    it.each([
      ['intervalKm = 0', { intervalKm: 0 }],
      ['intervalKm negativo', { intervalKm: -100 }],
      ['price negativo', { price: -1 }],
      ['sin name', { name: undefined }],
    ])('rechaza (400): %s', async (_l, body) => {
      const v = await mustCreateVehicle();
      const res = await createItem(v.id, body as Record<string, unknown>);
      expect(res.status).toBe(400);
    });

    it('un ítem que no pertenece al vehículo de la ruta -> 404', async () => {
      const a = await mustCreateVehicle();
      const b = await mustCreateVehicle();
      const item = (await createItem(a.id, {}).expect(201)).body.data;
      await patch(`/api/v1/vehicles/${b.id}/maintenance-items/${item.id}`, {
        price: 1,
      }).expect(404);
      const d = await del(`/api/v1/vehicles/${b.id}/maintenance-items/${item.id}`);
      expect(d.status).toBe(404);
    });

    it('catálogo de un vehículo inexistente -> 404', async () => {
      await get(`/api/v1/vehicles/${ID_FAKE}/maintenance-items`).expect(404);
    });
  });

  // ═══ AC-4 ═════════════════════════════════════════════════════════════════
  describe('AC-4: trip-estimate con el ejemplo canónico', () => {
    it('30 km / 60 min (v = 30), Ec 30, Eh 50, P 16.000 -> 14.890,91; no persiste', async () => {
      await setFuelPrice('diesel', 16000, '2033-01-01');
      const v = await mustCreateVehicle();
      await seedCatalog(v.id);
      const before = await tripsOf(v.id);

      const res = await estimate(v.id, { distanceKm: 30, durationMinutes: 60 });
      expect(res.status).toBe(200);
      const d = res.body.data;
      expect(num(d.avgSpeedKmh)).toBeCloseTo(30, 2);
      expect(num(d.effectiveKmPerGallon)).toBeCloseTo(36.67, 1);
      expect(num(d.gallons)).toBeCloseTo(0.818, 3);
      expect(num(d.fuelCost)).toBeCloseTo(13090.91, 2);
      expect(num(d.wearCost)).toBeCloseTo(1800, 2);
      expect(num(d.estimatedCost)).toBeCloseTo(14890.91, 2);
      expect(d.speedBand).toBe('mixed');
      expect(d.warnings ?? []).toEqual([]);

      // No persiste nada: ni trayectos ni gastos del vehículo.
      expect(await tripsOf(v.id)).toHaveLength(before.length);
      expect(await expensesOfVehicle(v.id)).toHaveLength(0);
    });

    it('sin autenticación -> 401', async () => {
      const v = await mustCreateVehicle();
      await api()
        .post(`/api/v1/vehicles/${v.id}/trip-estimate`)
        .send({ distanceKm: 30 })
        .expect(401);
    });

    it('vehículo inexistente -> 404', async () => {
      const res = await estimate(ID_FAKE, { distanceKm: 30 });
      expect(res.status).toBe(404);
    });
  });

  // ═══ AC-5 ═════════════════════════════════════════════════════════════════
  describe('AC-5: trip-estimate — casos borde', () => {
    let vehicleId: string;

    beforeAll(async () => {
      await setFuelPrice('diesel', 16000, '2033-01-01');
      const v = await mustCreateVehicle(); // Ec 30, Eh 50, 15/60
      vehicleId = v.id;
      await seedCatalog(vehicleId);
    });

    it.each([
      ['min = 0', { durationMinutes: 0 }],
      ['min ausente', {}],
      ['min null', { durationMinutes: null }],
    ])('%s -> Ec, NO_DURATION, speedBand unknown', async (_l, extra) => {
      const res = await estimate(vehicleId, { distanceKm: 30, ...extra });
      expect(res.status).toBe(200);
      const d = res.body.data;
      expect(num(d.effectiveKmPerGallon)).toBeCloseTo(30, 2);
      expect(d.warnings).toContain('NO_DURATION');
      expect(d.speedBand).toBe('unknown');
      expect(d.avgSpeedKmh).toBeNull();
    });

    it('v <= Vc (10 km en 60 min) -> Ec y congested', async () => {
      const res = await estimate(vehicleId, { distanceKm: 10, durationMinutes: 60 });
      expect(num(res.body.data.effectiveKmPerGallon)).toBeCloseTo(30, 2);
      expect(res.body.data.speedBand).toBe('congested');
    });

    it('v >= Vf (100 km en 60 min) -> Eh y free_flow', async () => {
      const res = await estimate(vehicleId, { distanceKm: 100, durationMinutes: 60 });
      expect(num(res.body.data.effectiveKmPerGallon)).toBeCloseTo(50, 2);
      expect(res.body.data.speedBand).toBe('free_flow');
    });

    it('catálogo vacío -> desgaste 0 + EMPTY_MAINTENANCE_CATALOG', async () => {
      const empty = await mustCreateVehicle();
      const res = await estimate(empty.id, { distanceKm: 30, durationMinutes: 60 });
      expect(res.status).toBe(200);
      expect(num(res.body.data.wearCost)).toBe(0);
      expect(res.body.data.warnings).toContain('EMPTY_MAINTENANCE_CATALOG');
    });

    it('catálogo con todo inactivo -> igual que vacío', async () => {
      const v = await mustCreateVehicle();
      const { aceite, llantas } = await seedCatalog(v.id);
      for (const item of [aceite, llantas]) {
        await patch(`/api/v1/vehicles/${v.id}/maintenance-items/${item.id}`, {
          isActive: false,
        }).expect(200);
      }
      const res = await estimate(v.id, { distanceKm: 30, durationMinutes: 60 });
      expect(num(res.body.data.wearCost)).toBe(0);
      expect(res.body.data.warnings).toContain('EMPTY_MAINTENANCE_CATALOG');
    });

    it('sin precio de combustible -> costos null + NO_FUEL_PRICE (galones sí)', async () => {
      await clearFuelPrice('extra');
      const v = await mustCreateVehicle({ fuelType: 'extra' });
      await seedCatalog(v.id);
      const res = await estimate(v.id, { distanceKm: 30, durationMinutes: 60 });
      expect(res.status).toBe(200);
      const d = res.body.data;
      expect(d.fuelCost).toBeNull();
      expect(d.estimatedCost).toBeNull();
      expect(d.costPerKm).toBeNull();
      expect(num(d.gallons)).toBeCloseTo(0.818, 3);
      expect(d.warnings).toContain('NO_FUEL_PRICE');
      expect(d.fuelPriceSource ?? null).toBeNull();
    });

    it('override fuelPricePerGallon se usa y NO se persiste', async () => {
      await clearFuelPrice('extra');
      const v = await mustCreateVehicle({ fuelType: 'extra' });
      const res = await estimate(v.id, {
        distanceKm: 30,
        durationMinutes: null,
        fuelPricePerGallon: 20000,
      });
      expect(res.status).toBe(200);
      expect(num(res.body.data.fuelCost)).toBeCloseTo(20000, 2); // 1 gal · 20.000
      expect(num(res.body.data.fuelPricePerGallon)).toBe(20000);
      expect(res.body.data.fuelPriceSource).toBe('override');
      expect(res.body.data.warnings ?? []).not.toContain('NO_FUEL_PRICE');
      expect(await fuelPriceOf('extra')).toBeUndefined();
    });

    it('el override tiene prioridad sobre el precio vigente, sin modificarlo', async () => {
      await setFuelPrice('diesel', 16000, '2033-01-01');
      const res = await estimate(vehicleId, {
        distanceKm: 30,
        durationMinutes: null,
        fuelPricePerGallon: 10000,
      });
      expect(num(res.body.data.fuelCost)).toBeCloseTo(10000, 2);
      expect(num((await fuelPriceOf('diesel')).pricePerGallon)).toBe(16000);
    });

    it.each([
      ['distanceKm = 0', { distanceKm: 0 }],
      ['distanceKm negativo', { distanceKm: -3 }],
      ['sin distanceKm', {}],
    ])('%s -> 400', async (_l, body) => {
      const res = await estimate(vehicleId, body);
      expect(res.status).toBe(400);
    });

    it('un vehículo inactivo sí se puede calcular', async () => {
      const v = await mustCreateVehicle();
      await patch(`/api/v1/vehicles/${v.id}`, { isActive: false }).expect(200);
      const res = await estimate(v.id, { distanceKm: 10, durationMinutes: 30 });
      expect(res.status).toBe(200);
    });
  });

  // ═══ AC-6 ═════════════════════════════════════════════════════════════════
  describe('AC-6: trayecto con snapshot y costos estimados', () => {
    it('guarda snapshot y costos; sin peajes/parqueadero no crea Expense', async () => {
      await setFuelPrice('diesel', 16000, '2033-01-01');
      const v = await mustCreateVehicle();
      await seedCatalog(v.id);

      const res = await createTrip(v.id, {
        origin: 'Casa',
        destination: 'Oficina',
      });
      expect(res.status).toBe(201);
      const t = res.body.data;
      expect(t.fuelType).toBe('diesel');
      expect(num(t.fuelPricePerGallon)).toBe(16000);
      expect(num(t.cityKmPerGallon)).toBe(30);
      expect(num(t.highwayKmPerGallon)).toBe(50);
      expect(num(t.congestionSpeedKmh)).toBe(15);
      expect(num(t.freeFlowSpeedKmh)).toBe(60);
      expect(num(t.wearCostPerKm)).toBe(60);
      expect(num(t.avgSpeedKmh)).toBeCloseTo(30, 2);
      expect(num(t.gallonsEstimated)).toBeCloseTo(0.818, 3);
      expect(num(t.fuelCost)).toBeCloseTo(13090.91, 2);
      expect(num(t.wearCost)).toBeCloseTo(1800, 2);
      expect(num(t.estimatedCost)).toBeCloseTo(14890.91, 2);
      expect(t.extrasExpenseId ?? null).toBeNull();

      expect(await expensesOfVehicle(v.id)).toHaveLength(0);
      const list = await tripsOf(v.id);
      expect(list.map((x) => x.id)).toContain(t.id);
    });

    it('sin duración se asume trancón (rendimiento de ciudad)', async () => {
      await setFuelPrice('diesel', 16000, '2033-01-01');
      const v = await mustCreateVehicle();
      const res = await createTrip(v.id, { durationMinutes: undefined });
      expect(res.status).toBe(201);
      expect(num(res.body.data.effectiveKmPerGallon)).toBeCloseTo(30, 2);
      expect(res.body.data.avgSpeedKmh ?? null).toBeNull();
    });

    it('sin precio de combustible -> 400', async () => {
      await clearFuelPrice('extra');
      const v = await mustCreateVehicle({ fuelType: 'extra' });
      const res = await createTrip(v.id, {});
      expect(res.status).toBe(400);
      expect(await tripsOf(v.id)).toHaveLength(0);
    });

    it('vehículo inactivo -> 400', async () => {
      await setFuelPrice('diesel', 16000, '2033-01-01');
      const v = await mustCreateVehicle();
      await patch(`/api/v1/vehicles/${v.id}`, { isActive: false }).expect(200);
      const res = await createTrip(v.id, {});
      expect(res.status).toBe(400);
    });

    it.each([
      ['distanceKm = 0', { distanceKm: 0 }],
      ['distanceKm negativo', { distanceKm: -2 }],
      ['durationMinutes negativo', { durationMinutes: -5 }],
      ['sin description', { description: undefined }],
      ['sin date', { date: undefined }],
    ])('rechaza (400): %s', async (_l, body) => {
      await setFuelPrice('diesel', 16000, '2033-01-01');
      const v = await mustCreateVehicle();
      const res = await createTrip(v.id, body as Record<string, unknown>);
      expect(res.status).toBe(400);
    });

    it('un trayecto que no pertenece al vehículo de la ruta -> 404', async () => {
      await setFuelPrice('diesel', 16000, '2033-01-01');
      const a = await mustCreateVehicle();
      const b = await mustCreateVehicle();
      const t = (await createTrip(a.id, {}).expect(201)).body.data;
      await get(`/api/v1/vehicles/${b.id}/trips/${t.id}`).expect(404);
      await patch(`/api/v1/vehicles/${b.id}/trips/${t.id}`, {
        distanceKm: 5,
      }).expect(404);
    });

    it('GET de trayectos filtra por year y month', async () => {
      await setFuelPrice('diesel', 16000, '2033-01-01');
      const v = await mustCreateVehicle();
      await createTrip(v.id, { date: dateIn(2033, 7, 5) }).expect(201);
      await createTrip(v.id, { date: dateIn(2033, 8, 5) }).expect(201);
      const res = await get(
        `/api/v1/vehicles/${v.id}/trips?year=2033&month=7`,
      ).expect(200);
      expect(res.body.data).toHaveLength(1);
      expect(String(res.body.data[0].date).slice(0, 7)).toBe('2033-07');
    });
  });

  // ═══ AC-7 ═════════════════════════════════════════════════════════════════
  describe('AC-7: el snapshot no cambia con los precios; PATCH recalcula', () => {
    it('cambiar el precio del combustible o del catálogo no altera estimatedCost guardado', async () => {
      await setFuelPrice('diesel', 16000, '2033-01-01');
      const v = await mustCreateVehicle();
      const { aceite } = await seedCatalog(v.id);
      const t = (await createTrip(v.id, {}).expect(201)).body.data;
      expect(num(t.estimatedCost)).toBeCloseTo(14890.91, 2);

      await setFuelPrice('diesel', 20000, '2033-02-01');
      await patch(`/api/v1/vehicles/${v.id}/maintenance-items/${aceite.id}`, {
        price: 400000,
      }).expect(200);

      const after = (await get(`/api/v1/vehicles/${v.id}/trips/${t.id}`).expect(200))
        .body.data;
      expect(num(after.estimatedCost)).toBeCloseTo(14890.91, 2);
      expect(num(after.fuelPricePerGallon)).toBe(16000);
      expect(num(after.wearCostPerKm)).toBe(60);
    });

    it('PATCH de km/minutos recalcula con el snapshot (no con precios actuales)', async () => {
      await setFuelPrice('diesel', 16000, '2033-01-01');
      const v = await mustCreateVehicle();
      await seedCatalog(v.id);
      const t = (await createTrip(v.id, {}).expect(201)).body.data;
      await setFuelPrice('diesel', 20000, '2033-02-01');

      // 60 km en 120 min: misma v = 30 -> E = 36,667
      const res = await patch(`/api/v1/vehicles/${v.id}/trips/${t.id}`, {
        distanceKm: 60,
        durationMinutes: 120,
      }).expect(200);
      expect(num(res.body.data.fuelPricePerGallon)).toBe(16000);
      expect(num(res.body.data.fuelCost)).toBeCloseTo(26181.82, 2);
      expect(num(res.body.data.wearCost)).toBeCloseTo(3600, 2);
      expect(num(res.body.data.estimatedCost)).toBeCloseTo(29781.82, 2);
    });

    it('PATCH con recalculateWithCurrentPrices: true toma precio y catálogo actuales y actualiza el snapshot', async () => {
      await setFuelPrice('diesel', 16000, '2033-01-01');
      const v = await mustCreateVehicle();
      await seedCatalog(v.id);
      const t = (await createTrip(v.id, {}).expect(201)).body.data;

      await setFuelPrice('diesel', 20000, '2033-02-01');
      await createItem(v.id, { name: 'Frenos', price: 100000, intervalKm: 10000 }).expect(201); // +10 COP/km

      const res = await patch(`/api/v1/vehicles/${v.id}/trips/${t.id}`, {
        distanceKm: 60,
        durationMinutes: 120,
        recalculateWithCurrentPrices: true,
      }).expect(200);
      const d = res.body.data;
      expect(num(d.fuelPricePerGallon)).toBe(20000);
      expect(num(d.wearCostPerKm)).toBe(70);
      expect(num(d.fuelCost)).toBeCloseTo(32727.27, 2);
      expect(num(d.wearCost)).toBeCloseTo(4200, 2);
      expect(num(d.estimatedCost)).toBeCloseTo(36927.27, 2);
    });
  });

  // ═══ AC-8 ═════════════════════════════════════════════════════════════════
  describe('AC-8: peajes + parqueadero -> un Expense ejecutado', () => {
    let vehicleId: string;

    beforeAll(async () => {
      await setFuelPrice('diesel', 16000, '2033-01-01');
      vehicleId = (await mustCreateVehicle()).id;
    });

    it('crea UN Expense con la suma, vehicleId y presupuesto del mes (auto-creado)', async () => {
      expect(await budgetsOfMonth(2033, 6)).toHaveLength(0);

      const res = await createTrip(vehicleId, {
        date: dateIn(2033, 6, 15),
        tollsAmount: 8000,
        parkingAmount: 4000,
      });
      expect(res.status).toBe(201);
      const expenseId = res.body.data.extrasExpenseId;
      expect(expenseId).toBeTruthy();

      const exp = (await getExpense(expenseId).expect(200)).body.data;
      expect(num(exp.amount)).toBe(12000);
      expect(exp.executionStatus).toBe('executed');
      expect(exp.vehicle?.id ?? exp.vehicleId).toBe(vehicleId);
      expect(String(exp.date).slice(0, 10)).toBe(dateIn(2033, 6, 15));

      const budgets = await budgetsOfMonth(2033, 6);
      expect(budgets).toHaveLength(1);
      expect(exp.budget?.id).toBe(budgets[0].id);

      const linked = (await expensesOfVehicle(vehicleId)).filter(
        (e) => e.id === expenseId,
      );
      expect(linked).toHaveLength(1);
    });

    it('solo peajes -> un Expense con ese monto', async () => {
      const res = await createTrip(vehicleId, {
        date: dateIn(2033, 6, 16),
        tollsAmount: 3000,
      });
      expect(res.status).toBe(201);
      const exp = (await getExpense(res.body.data.extrasExpenseId).expect(200)).body
        .data;
      expect(num(exp.amount)).toBe(3000);
    });

    it('peajes y parqueadero en 0 al crear -> no hay Expense', async () => {
      const before = (await expensesOfVehicle(vehicleId)).length;
      const res = await createTrip(vehicleId, {
        date: dateIn(2033, 6, 17),
        tollsAmount: 0,
        parkingAmount: 0,
      });
      expect(res.status).toBe(201);
      expect(res.body.data.extrasExpenseId ?? null).toBeNull();
      expect(await expensesOfVehicle(vehicleId)).toHaveLength(before);
    });

    it('PATCH del monto actualiza el mismo Expense; llevarlos a 0 lo borra', async () => {
      const t = (
        await createTrip(vehicleId, {
          date: dateIn(2033, 6, 18),
          tollsAmount: 5000,
          parkingAmount: 1000,
        }).expect(201)
      ).body.data;
      const expenseId = t.extrasExpenseId;

      await patch(`/api/v1/vehicles/${vehicleId}/trips/${t.id}`, {
        tollsAmount: 7000,
      }).expect(200);
      const updated = (await getExpense(expenseId).expect(200)).body.data;
      expect(num(updated.amount)).toBe(8000);

      const zero = await patch(`/api/v1/vehicles/${vehicleId}/trips/${t.id}`, {
        tollsAmount: 0,
        parkingAmount: 0,
      }).expect(200);
      expect(zero.body.data.extrasExpenseId ?? null).toBeNull();
      await getExpense(expenseId).expect(404);
    });

    it('borrar el trayecto borra su Expense', async () => {
      const t = (
        await createTrip(vehicleId, {
          date: dateIn(2033, 6, 19),
          tollsAmount: 2000,
        }).expect(201)
      ).body.data;
      const d = await del(`/api/v1/vehicles/${vehicleId}/trips/${t.id}`);
      expect(d.status).toBe(204);
      await getExpense(t.extrasExpenseId).expect(404);
      await get(`/api/v1/vehicles/${vehicleId}/trips/${t.id}`).expect(404);
    });

    it('peajes negativos -> 400', async () => {
      const res = await createTrip(vehicleId, { tollsAmount: -1 });
      expect(res.status).toBe(400);
    });
  });

  // ═══ AC-9 ═════════════════════════════════════════════════════════════════
  describe('AC-9: tanqueo -> Expense ejecutado y actualización de precio', () => {
    it('crea un Expense ejecutado por totalAmount en el presupuesto de su mes, con vehicleId', async () => {
      await setFuelPrice('diesel', 11000, '2034-01-01');
      const v = await mustCreateVehicle();
      expect(await budgetsOfMonth(2034, 3)).toHaveLength(0);

      const res = await createRefuel(v.id, {
        date: dateIn(2034, 3, 10),
        odometer: 5000,
        gallons: 10,
        totalAmount: 120000,
        station: 'Terpel',
      });
      expect(res.status).toBe(201);
      expect(num(res.body.data.pricePerGallon)).toBe(12000); // derivado total/galones
      const exp = (await getExpense(res.body.data.expenseId).expect(200)).body.data;
      expect(num(exp.amount)).toBe(120000);
      expect(exp.executionStatus).toBe('executed');
      expect(exp.vehicle?.id ?? exp.vehicleId).toBe(v.id);
      const budgets = await budgetsOfMonth(2034, 3);
      expect(budgets).toHaveLength(1);
      expect(exp.budget?.id).toBe(budgets[0].id);
    });

    it('actualiza fuel_prices del tipo (source refuel) si su fecha >= effectiveDate vigente', async () => {
      await setFuelPrice('diesel', 11000, '2034-01-01');
      const v = await mustCreateVehicle();
      await createRefuel(v.id, {
        date: dateIn(2034, 3, 10),
        odometer: 5000,
        gallons: 10,
        totalAmount: 120000,
      }).expect(201);
      const row = await fuelPriceOf('diesel');
      expect(num(row.pricePerGallon)).toBe(12000);
      expect(row.source).toBe('refuel');
      expect(String(row.effectiveDate).slice(0, 10)).toBe('2034-03-10');
    });

    it('NO actualiza el precio si el tanqueo es anterior al effectiveDate vigente', async () => {
      await setFuelPrice('diesel', 12000, '2034-06-01');
      const v = await mustCreateVehicle();
      await createRefuel(v.id, {
        date: dateIn(2034, 5, 10),
        odometer: 4800,
        gallons: 10,
        totalAmount: 90000, // 9.000 / gal
      }).expect(201);
      const row = await fuelPriceOf('diesel');
      expect(num(row.pricePerGallon)).toBe(12000);
      expect(row.source).toBe('manual');
    });

    it('respeta un pricePerGallon explícito', async () => {
      await setFuelPrice('diesel', 11000, '2034-01-01');
      const v = await mustCreateVehicle();
      const res = await createRefuel(v.id, {
        date: dateIn(2034, 3, 12),
        pricePerGallon: 12000,
        gallons: 10,
        totalAmount: 120000,
      });
      expect(res.status).toBe(201);
      expect(num(res.body.data.pricePerGallon)).toBe(12000);
    });

    it('un vehículo inactivo -> 400', async () => {
      const v = await mustCreateVehicle();
      await patch(`/api/v1/vehicles/${v.id}`, { isActive: false }).expect(200);
      const res = await createRefuel(v.id, {});
      expect(res.status).toBe(400);
    });

    it('expenseType: el Expense toma el indicado (trabajo) y por defecto es basico', async () => {
      await setFuelPrice('diesel', 11000, '2034-01-01');
      const v = await mustCreateVehicle();
      const def = (
        await createRefuel(v.id, { odometer: 100, date: dateIn(2034, 3, 11) }).expect(201)
      ).body.data;
      expect((await getExpense(def.expenseId).expect(200)).body.data.type).toBe('basico');
      const work = (
        await createRefuel(v.id, {
          odometer: 200,
          date: dateIn(2034, 3, 12),
          expenseType: 'trabajo',
        }).expect(201)
      ).body.data;
      expect((await getExpense(work.expenseId).expect(200)).body.data.type).toBe('trabajo');
    });

    it.each(['ahorro', 'pago_deuda'])(
      'expenseType %s en un tanqueo -> 400',
      async (type) => {
        const v = await mustCreateVehicle();
        const res = await createRefuel(v.id, { expenseType: type });
        expect(res.status).toBe(400);
        expect(await refuelsOf(v.id)).toHaveLength(0);
      },
    );

    it('el listado de tanqueos filtra por year y month', async () => {
      await setFuelPrice('diesel', 11000, '2034-01-01');
      const v = await mustCreateVehicle();
      await createRefuel(v.id, { odometer: 100, date: dateIn(2034, 4, 5) }).expect(201);
      await createRefuel(v.id, { odometer: 200, date: dateIn(2034, 5, 5) }).expect(201);
      const res = await get(`/api/v1/vehicles/${v.id}/refuels?year=2034&month=4`).expect(
        200,
      );
      expect(res.body.data).toHaveLength(1);
      expect(String(res.body.data[0].date).slice(0, 7)).toBe('2034-04');
    });

    it.each([
      ['sin odometer', { odometer: undefined }],
      ['gallons = 0', { gallons: 0 }],
      ['totalAmount = 0', { totalAmount: 0 }],
      ['odometer negativo', { odometer: -1 }],
    ])('rechaza (400): %s', async (_l, body) => {
      const v = await mustCreateVehicle();
      const res = await createRefuel(v.id, body as Record<string, unknown>);
      expect(res.status).toBe(400);
    });
  });

  // ═══ AC-10 ════════════════════════════════════════════════════════════════
  describe('AC-10: odómetro inconsistente con las demás fechas -> 400', () => {
    let vehicleId: string;

    beforeAll(async () => {
      await setFuelPrice('diesel', 11000, '2034-01-01');
      vehicleId = (await mustCreateVehicle()).id;
      await createRefuel(vehicleId, {
        date: dateIn(2034, 5, 10),
        odometer: 6000,
      }).expect(201);
      await createRefuel(vehicleId, {
        date: dateIn(2034, 7, 10),
        odometer: 7000,
      }).expect(201);
    });

    it('odómetro menor que el de un tanqueo anterior en fecha -> 400', async () => {
      const res = await createRefuel(vehicleId, {
        date: dateIn(2034, 8, 10),
        odometer: 5000,
      });
      expect(res.status).toBe(400);
    });

    it('odómetro mayor que el de un tanqueo posterior en fecha -> 400', async () => {
      const res = await createRefuel(vehicleId, {
        date: dateIn(2034, 4, 10),
        odometer: 6500,
      });
      expect(res.status).toBe(400);
    });

    it('un tanqueo intercalado con odómetro entre los vecinos -> 201', async () => {
      const res = await createRefuel(vehicleId, {
        date: dateIn(2034, 6, 10),
        odometer: 6500,
      });
      expect(res.status).toBe(201);
    });

    it('odómetro igual al del tanqueo anterior -> permitido (monótono no decreciente)', async () => {
      const res = await createRefuel(vehicleId, {
        date: dateIn(2034, 7, 20),
        odometer: 7000,
      });
      expect(res.status).toBe(201);
    });

    it('PATCH del odómetro que rompe la monotonía -> 400', async () => {
      const list = await refuelsOf(vehicleId);
      const target = list.find((r) => r.odometer === 7000);
      const res = await patch(`/api/v1/vehicles/${vehicleId}/refuels/${target.id}`, {
        odometer: 5500,
      });
      expect(res.status).toBe(400);
    });

    it('el 400 no deja Expense huérfano', async () => {
      const before = (await expensesOfVehicle(vehicleId)).length;
      await createRefuel(vehicleId, {
        date: dateIn(2034, 9, 10),
        odometer: 100,
      }).expect(400);
      expect(await expensesOfVehicle(vehicleId)).toHaveLength(before);
    });
  });

  // ═══ AC-11 ════════════════════════════════════════════════════════════════
  describe('AC-11: rendimiento real entre llenos', () => {
    it('L1 (10.000 km), parcial P (10.200, 3 gal), L2 (10.500, 7 gal) -> L2 = 50; L1 y P null', async () => {
      await setFuelPrice('diesel', 11000, '2034-01-01');
      const v = await mustCreateVehicle();
      await createRefuel(v.id, {
        date: dateIn(2034, 7, 1),
        odometer: 10000,
        gallons: 10,
        totalAmount: 110000,
        isFullTank: true,
      }).expect(201);
      await createRefuel(v.id, {
        date: dateIn(2034, 7, 10),
        odometer: 10200,
        gallons: 3,
        totalAmount: 33000,
        isFullTank: false,
      }).expect(201);
      await createRefuel(v.id, {
        date: dateIn(2034, 7, 20),
        odometer: 10500,
        gallons: 7,
        totalAmount: 77000,
        isFullTank: true,
      }).expect(201);

      const list = await refuelsOf(v.id);
      const byOdo = (odo: number) => list.find((r) => r.odometer === odo);
      expect(byOdo(10000).realKmPerGallon).toBeNull();
      expect(byOdo(10200).realKmPerGallon).toBeNull();
      expect(num(byOdo(10500).realKmPerGallon)).toBe(50);

      expect(num((await vehicleFromList(v.id)).realKmPerGallon)).toBe(50);
      expect(num((await vehicleFromList(v.id)).currentOdometer)).toBe(10500);
    });
  });

  // ═══ AC-12 ════════════════════════════════════════════════════════════════
  describe('AC-12: mantenimiento realizado -> Expense; updateCatalogPrice', () => {
    it('crea un Expense ejecutado en el presupuesto del mes con vehicleId', async () => {
      const v = await mustCreateVehicle();
      const res = await createRecord(v.id, {
        date: dateIn(2034, 8, 10),
        odometer: 12000,
        amount: 250000,
      });
      expect(res.status).toBe(201);
      const exp = (await getExpense(res.body.data.expenseId).expect(200)).body.data;
      expect(num(exp.amount)).toBe(250000);
      expect(exp.executionStatus).toBe('executed');
      expect(exp.vehicle?.id ?? exp.vehicleId).toBe(v.id);
      const budgets = await budgetsOfMonth(2034, 8);
      expect(exp.budget?.id).toBe(budgets[0].id);
    });

    it('updateCatalogPrice: true con itemId actualiza el precio del ítem al monto', async () => {
      const v = await mustCreateVehicle();
      const { aceite } = await seedCatalog(v.id);
      await createRecord(v.id, {
        itemId: aceite.id,
        amount: 250000,
        updateCatalogPrice: true,
      }).expect(201);
      const items = (
        await get(`/api/v1/vehicles/${v.id}/maintenance-items`).expect(200)
      ).body.data as any[];
      expect(num(items.find((i) => i.id === aceite.id).price)).toBe(250000);
    });

    it('por defecto (sin updateCatalogPrice) el precio del ítem no cambia', async () => {
      const v = await mustCreateVehicle();
      const { aceite } = await seedCatalog(v.id);
      await createRecord(v.id, { itemId: aceite.id, amount: 300000 }).expect(201);
      const items = (
        await get(`/api/v1/vehicles/${v.id}/maintenance-items`).expect(200)
      ).body.data as any[];
      expect(num(items.find((i) => i.id === aceite.id).price)).toBe(200000);
    });

    it('lista los mantenimientos del vehículo', async () => {
      const v = await mustCreateVehicle();
      const r = (await createRecord(v.id, {}).expect(201)).body.data;
      const list = await get(`/api/v1/vehicles/${v.id}/maintenance-records`).expect(200);
      expect((list.body.data as any[]).map((x) => x.id)).toContain(r.id);
    });

    it.each([
      ['amount = 0', { amount: 0 }],
      ['sin description', { description: undefined }],
      ['updateCatalogPrice: true sin itemId', { updateCatalogPrice: true }],
      ['expenseType ahorro', { expenseType: 'ahorro' }],
      ['expenseType pago_deuda', { expenseType: 'pago_deuda' }],
    ])('rechaza (400): %s', async (_l, body) => {
      const v = await mustCreateVehicle();
      const res = await createRecord(v.id, body as Record<string, unknown>);
      expect(res.status).toBe(400);
    });

    it('itemId inexistente -> 404', async () => {
      const v = await mustCreateVehicle();
      const res = await createRecord(v.id, { itemId: ID_FAKE });
      expect(res.status).toBe(404);
    });

    it('itemId de otro vehículo -> 404', async () => {
      const a = await mustCreateVehicle();
      const b = await mustCreateVehicle();
      const item = (await createItem(a.id, {}).expect(201)).body.data;
      const res = await createRecord(b.id, { itemId: item.id });
      expect(res.status).toBe(404);
    });

    it('el listado de mantenimientos filtra por year y month', async () => {
      const v = await mustCreateVehicle();
      await createRecord(v.id, { date: dateIn(2034, 8, 5) }).expect(201);
      await createRecord(v.id, { date: dateIn(2034, 9, 5) }).expect(201);
      const res = await get(
        `/api/v1/vehicles/${v.id}/maintenance-records?year=2034&month=8`,
      ).expect(200);
      expect(res.body.data).toHaveLength(1);
      expect(String(res.body.data[0].date).slice(0, 7)).toBe('2034-08');
    });

    it('con el vehículo archivado se puede crear un mantenimiento y editar un tanqueo existente', async () => {
      await setFuelPrice('diesel', 11000, '2034-01-01');
      const v = await mustCreateVehicle();
      const refuel = (
        await createRefuel(v.id, { odometer: 500, date: dateIn(2034, 8, 6) }).expect(201)
      ).body.data;
      await patch(`/api/v1/vehicles/${v.id}`, { isActive: false }).expect(200);

      const rec = await createRecord(v.id, { date: dateIn(2034, 8, 7) });
      expect(rec.status).toBe(201);
      const edit = await patch(`/api/v1/vehicles/${v.id}/refuels/${refuel.id}`, {
        totalAmount: 125000,
      });
      expect(edit.status).toBe(200);
    });
  });

  // ═══ AC-13 ════════════════════════════════════════════════════════════════
  describe('AC-13: propagación al Expense y desvinculación', () => {
    beforeAll(async () => {
      await setFuelPrice('diesel', 11000, '2034-01-01');
    });

    it('editar monto y fecha de un tanqueo actualiza su Expense sin cambiarlo de presupuesto', async () => {
      const v = await mustCreateVehicle();
      const r = (
        await createRefuel(v.id, {
          date: dateIn(2034, 9, 5),
          odometer: 1000,
          gallons: 10,
          totalAmount: 100000,
        }).expect(201)
      ).body.data;
      const before = (await getExpense(r.expenseId).expect(200)).body.data;

      await patch(`/api/v1/vehicles/${v.id}/refuels/${r.id}`, {
        totalAmount: 130000,
        date: dateIn(2034, 10, 5),
      }).expect(200);

      const after = (await getExpense(r.expenseId).expect(200)).body.data;
      expect(num(after.amount)).toBe(130000);
      expect(String(after.date).slice(0, 10)).toBe(dateIn(2034, 10, 5));
      expect(after.budget?.id).toBe(before.budget?.id); // sigue en el de septiembre
    });

    it('editar monto y fecha de un mantenimiento actualiza su Expense sin cambiarlo de presupuesto', async () => {
      const v = await mustCreateVehicle();
      const r = (
        await createRecord(v.id, { date: dateIn(2034, 9, 6), amount: 100000 }).expect(
          201,
        )
      ).body.data;
      const before = (await getExpense(r.expenseId).expect(200)).body.data;

      await patch(`/api/v1/vehicles/${v.id}/maintenance-records/${r.id}`, {
        amount: 140000,
        date: dateIn(2034, 10, 6),
      }).expect(200);

      const after = (await getExpense(r.expenseId).expect(200)).body.data;
      expect(num(after.amount)).toBe(140000);
      expect(String(after.date).slice(0, 10)).toBe(dateIn(2034, 10, 6));
      expect(after.budget?.id).toBe(before.budget?.id);
    });

    it('editar el Expense desde el presupuesto NO se propaga de vuelta al registro (D6)', async () => {
      const v = await mustCreateVehicle();
      const r = (
        await createRecord(v.id, { amount: 100000 }).expect(201)
      ).body.data;
      await patch(`/api/v1/finances/expenses/${r.expenseId}`, {
        amount: 999000,
        date: dateIn(2034, 8, 11),
      }).expect(200);
      const rec = (
        await get(`/api/v1/vehicles/${v.id}/maintenance-records/${r.id}`).expect(200)
      ).body.data;
      expect(num(rec.amount)).toBe(100000);
    });

    it('borrar el Expense deja el tanqueo con expenseId = null, sin error', async () => {
      const v = await mustCreateVehicle();
      const r = (
        await createRefuel(v.id, { odometer: 2000, date: dateIn(2034, 11, 5) }).expect(
          201,
        )
      ).body.data;
      const d = await del(`/api/v1/finances/expenses/${r.expenseId}`);
      expect(d.status).toBe(204);
      const res = await get(`/api/v1/vehicles/${v.id}/refuels/${r.id}`).expect(200);
      expect(res.body.data.expenseId ?? null).toBeNull();
    });

    it('borrar el presupuesto deja el mantenimiento con expenseId = null, sin error', async () => {
      const v = await mustCreateVehicle();
      const r = (
        await createRecord(v.id, { date: dateIn(2034, 12, 5) }).expect(201)
      ).body.data;
      const exp = (await getExpense(r.expenseId).expect(200)).body.data;
      const d = await del(`/api/v1/finances/budgets/${exp.budget.id}`);
      expect(d.status).toBe(200); // spec-035: devuelve el resumen de lo borrado
      const res = await get(
        `/api/v1/vehicles/${v.id}/maintenance-records/${r.id}`,
      ).expect(200);
      expect(res.body.data.expenseId ?? null).toBeNull();
    });

    it('borrar el registro borra su Expense (D6)', async () => {
      const v = await mustCreateVehicle();
      const r = (
        await createRefuel(v.id, { odometer: 3000, date: dateIn(2034, 11, 8) }).expect(
          201,
        )
      ).body.data;
      const d = await del(`/api/v1/vehicles/${v.id}/refuels/${r.id}`);
      expect(d.status).toBe(204);
      await getExpense(r.expenseId).expect(404);
    });
  });

  // ═══ AC-14 ════════════════════════════════════════════════════════════════
  describe('AC-14: Expense.vehicleId', () => {
    // Los gastos caen en presupuestos de 2035: la limpieza por barrido los borra.
    const createExpense = (body: Record<string, unknown>) =>
      post('/api/v1/finances/expenses', {
        description: '[E2E-041] Gasto',
        type: 'basico',
        amount: 5000,
        date: dateIn(2035, 6, 10),
        ...body,
      });

    it('POST acepta vehicleId y la respuesta trae vehicle {id, name}', async () => {
      const v = await mustCreateVehicle({ name: '[E2E-041] Con gasto' });
      const res = await createExpense({ vehicleId: v.id });
      expect(res.status).toBe(201);
      expect(res.body.data.vehicle).toMatchObject({
        id: v.id,
        name: '[E2E-041] Con gasto',
      });
    });

    it('PATCH vehicleId null desvincula y un id lo vuelve a vincular', async () => {
      const v = await mustCreateVehicle();
      const e = (await createExpense({ vehicleId: v.id }).expect(201)).body.data;
      const un = await patch(`/api/v1/finances/expenses/${e.id}`, {
        vehicleId: null,
      }).expect(200);
      expect(un.body.data.vehicle ?? null).toBeNull();
      const re = await patch(`/api/v1/finances/expenses/${e.id}`, {
        vehicleId: v.id,
      }).expect(200);
      expect(re.body.data.vehicle?.id).toBe(v.id);
    });

    it('GET ?vehicleId= filtra por vehículo', async () => {
      const a = await mustCreateVehicle();
      const b = await mustCreateVehicle();
      const ea = (await createExpense({ vehicleId: a.id }).expect(201)).body.data;
      await createExpense({ vehicleId: b.id }).expect(201);
      await createExpense({}).expect(201); // sin vehículo
      const list = await expensesOfVehicle(a.id);
      expect(list.map((e) => e.id)).toEqual([ea.id]);
    });

    it('vehículo inexistente -> 404 (POST y PATCH)', async () => {
      const res = await createExpense({ vehicleId: ID_FAKE });
      expect(res.status).toBe(404);

      const ok = (await createExpense({}).expect(201)).body.data;
      const p = await patch(`/api/v1/finances/expenses/${ok.id}`, {
        vehicleId: ID_FAKE,
      });
      expect(p.status).toBe(404);
    });

    it('cambiar o quitar vehicleId de un Expense generado (tanqueo, mantenimiento, extras) -> 400; su monto sí se edita', async () => {
      await setFuelPrice('diesel', 11000, '2034-01-01');
      const v = await mustCreateVehicle();
      const other = await mustCreateVehicle();
      const refuel = (
        await createRefuel(v.id, { odometer: 900, date: dateIn(2035, 4, 5) }).expect(201)
      ).body.data;
      const record = (
        await createRecord(v.id, { date: dateIn(2035, 4, 6) }).expect(201)
      ).body.data;
      const trip = (
        await createTrip(v.id, { date: dateIn(2035, 4, 7), tollsAmount: 3000 }).expect(201)
      ).body.data;

      for (const expenseId of [
        refuel.expenseId,
        record.expenseId,
        trip.extrasExpenseId,
      ]) {
        const unlink = await patch(`/api/v1/finances/expenses/${expenseId}`, {
          vehicleId: null,
        });
        expect(unlink.status).toBe(400);
        const change = await patch(`/api/v1/finances/expenses/${expenseId}`, {
          vehicleId: other.id,
        });
        expect(change.status).toBe(400);

        const exp = (await getExpense(expenseId).expect(200)).body.data;
        expect(exp.vehicle?.id).toBe(v.id);

        // el monto y la fecha sí se pueden editar (D6)
        const edit = await patch(`/api/v1/finances/expenses/${expenseId}`, {
          amount: 77777,
        });
        expect(edit.status).toBe(200);
        expect(num(edit.body.data.amount)).toBe(77777);
      }
    });

    it('vehicleId en un aporte de ahorro -> 400', async () => {
      const v = await mustCreateVehicle();
      const res = await createExpense({
        type: 'ahorro',
        savingsMovement: 'aporte',
        vehicleId: v.id,
      });
      expect(res.status).toBe(400);
    });

    it('PATCH vehicleId en un gasto que es aporte de ahorro -> 400', async () => {
      const v = await mustCreateVehicle();
      const e = (
        await createExpense({ type: 'ahorro', savingsMovement: 'aporte' }).expect(201)
      ).body.data;
      const res = await patch(`/api/v1/finances/expenses/${e.id}`, {
        vehicleId: v.id,
      });
      expect(res.status).toBe(400);
    });

    it('duplicar un gasto conserva vehicleId', async () => {
      const v = await mustCreateVehicle();
      const e = (await createExpense({ vehicleId: v.id }).expect(201)).body.data;
      const dup = await post(`/api/v1/finances/expenses/${e.id}/duplicate`, {
        month: 7,
        year: 2035,
      });
      expect(dup.status).toBe(201);
      expect(dup.body.data.vehicle?.id).toBe(v.id);
    });

    it('duplicar un presupuesto conserva vehicleId en los gastos copiados', async () => {
      const v = await mustCreateVehicle();
      const e = (
        await createExpense({
          vehicleId: v.id,
          plannedAmount: 5000,
          date: dateIn(2035, 8, 10),
        }).expect(201)
      ).body.data;
      const dup = await post(`/api/v1/finances/budgets/${e.budget.id}/duplicate`, {
        month: 9,
        year: 2035,
      });
      expect(dup.status).toBe(201);
      const copy = (await get(`/api/v1/finances/budgets/${dup.body.data.budget.id}`).expect(200))
        .body.data;
      const copied = (copy.expenses as any[]).filter((x) => x.vehicle?.id === v.id);
      expect(copied.length).toBeGreaterThanOrEqual(1);
    });

    it('GET /budgets/:id marca generatedByVehicle solo en los gastos generados', async () => {
      await setFuelPrice('diesel', 11000, '2034-01-01');
      const v = await mustCreateVehicle();
      const refuel = (
        await createRefuel(v.id, { odometer: 700, date: dateIn(2035, 11, 5) }).expect(201)
      ).body.data;
      const manual = (
        await createExpense({ vehicleId: v.id, date: dateIn(2035, 11, 6) }).expect(201)
      ).body.data;
      const b = (await get(`/api/v1/finances/budgets/${manual.budget.id}`).expect(200))
        .body.data;
      const byId = (id: string) => (b.expenses as any[]).find((x) => x.id === id);
      expect(byId(refuel.expenseId).generatedByVehicle).toBe(true);
      expect(byId(manual.id).generatedByVehicle ?? false).toBe(false);
    });

    it('GET /budgets/:id incluye vehicle en sus gastos', async () => {
      const v = await mustCreateVehicle();
      const e = (
        await createExpense({ vehicleId: v.id, date: dateIn(2035, 10, 10) }).expect(201)
      ).body.data;
      const b = (await get(`/api/v1/finances/budgets/${e.budget.id}`).expect(200)).body
        .data;
      expect((b.expenses as any[]).find((x) => x.id === e.id).vehicle?.id).toBe(v.id);
    });
  });

  // ═══ AC-15 ════════════════════════════════════════════════════════════════
  describe('AC-15: resumen mensual por vehículo, sin doble conteo (2035-03)', () => {
    let vehicleId: string;
    let archivedId: string;

    beforeAll(async () => {
      await setFuelPrice('diesel', 16000, '2035-01-01');

      // Deuda del vehículo: 2 cuotas de 400.000 desde 2035-03.
      const debtRes = await post('/api/v1/finances/debts', {
        description: '[E2E-041] Crédito vehículo',
        productValue: 800000,
        installmentValue: 400000,
        totalInstallments: 2,
        startMonth: 3,
        startYear: 2035,
      });
      expect(debtRes.status).toBe(201);
      createdDebtIds.push(debtRes.body.data.id);

      vehicleId = (await mustCreateVehicle({ debtId: debtRes.body.data.id })).id;
      await seedCatalog(vehicleId);

      // Trayectos estimados.
      await createTrip(vehicleId, {
        date: dateIn(2035, 3, 10),
        distanceKm: 30,
        durationMinutes: 60,
        tollsAmount: 10000,
        parkingAmount: 5000,
      }).expect(201); // 14.890,91 + extras 15.000
      await createTrip(vehicleId, {
        date: dateIn(2035, 3, 20),
        distanceKm: 10,
        durationMinutes: undefined,
      }).expect(201); // 5.333,33 + 600

      // Tanqueos reales (dos llenos: 150 km / 5 gal = 30 km/gal).
      await createRefuel(vehicleId, {
        date: dateIn(2035, 3, 12),
        odometer: 1000,
        gallons: 5,
        totalAmount: 80000,
        isFullTank: true,
      }).expect(201);
      await createRefuel(vehicleId, {
        date: dateIn(2035, 3, 25),
        odometer: 1150,
        gallons: 5,
        totalAmount: 85000,
        isFullTank: true,
      }).expect(201);

      // Mantenimiento realizado.
      await createRecord(vehicleId, {
        date: dateIn(2035, 3, 18),
        amount: 200000,
      }).expect(201);

      // Gastos fijos vinculados al vehículo (no a registros): uno solo planeado y uno ejecutado.
      const fixedPlanned = await post('/api/v1/finances/expenses', {
        description: '[E2E-041] Seguro (plan)',
        type: 'basico',
        plannedAmount: 50000,
        date: undefined,
        budgetId: (await budgetsOfMonth(2035, 3))[0].id,
        vehicleId,
      });
      expect(fixedPlanned.status).toBe(201);
      const fixedExecuted = await post('/api/v1/finances/expenses', {
        description: '[E2E-041] Impuesto (real)',
        type: 'basico',
        amount: 100000,
        date: dateIn(2035, 3, 5),
        vehicleId,
      });
      expect(fixedExecuted.status).toBe(201);

      // Vehículo archivado (no debe aparecer en el resumen de todos).
      archivedId = (await mustCreateVehicle({ name: '[E2E-041] Archivado' })).id;
      await patch(`/api/v1/vehicles/${archivedId}`, { isActive: false }).expect(200);
    });

    const summaryOf = async (path: string) =>
      (await get(path).expect(200)).body.data;

    it('trips: nº, km, combustible, desgaste y estimado del mes', async () => {
      const s = await summaryOf(
        `/api/v1/vehicles/${vehicleId}/monthly-summary?year=2035&month=3`,
      );
      expect(s.vehicle.id).toBe(vehicleId);
      expect(s.year).toBe(2035);
      expect(s.month).toBe(3);
      expect(s.trips.count).toBe(2);
      expect(num(s.trips.distanceKm)).toBe(40);
      expect(num(s.trips.estimatedFuelCost)).toBeCloseTo(18424.24, 1);
      expect(num(s.trips.estimatedWearCost)).toBeCloseTo(2400, 1);
      expect(num(s.trips.estimatedCost)).toBeCloseTo(20824.24, 1);
    });

    it('real: tanqueos, mantenimiento, extras de trayecto, fijos y cuotas de deuda', async () => {
      const s = await summaryOf(
        `/api/v1/vehicles/${vehicleId}/monthly-summary?year=2035&month=3`,
      );
      expect(s.real.refuels.count).toBe(2);
      expect(num(s.real.refuels.gallons)).toBe(10);
      expect(num(s.real.refuels.total)).toBe(165000);
      expect(s.real.maintenance.count).toBe(1);
      expect(num(s.real.maintenance.total)).toBe(200000);
      expect(num(s.real.tripExtras.total)).toBe(15000);
      expect(num(s.real.fixed.plannedTotal)).toBe(50000);
      expect(num(s.real.fixed.executedTotal)).toBe(100000);
      expect(num(s.real.debtInstallments.plannedTotal)).toBe(400000);
      expect(num(s.real.debtInstallments.executedTotal)).toBe(0);
    });

    it('sin doble conteo: los Expense de tanqueos/mantenimiento/extras no aparecen en "fijos"', async () => {
      const s = await summaryOf(
        `/api/v1/vehicles/${vehicleId}/monthly-summary?year=2035&month=3`,
      );
      // fijos ejecutados = solo el impuesto de 100.000 (no 165.000 + 200.000 + 15.000 + 100.000)
      expect(num(s.real.fixed.executedTotal)).toBe(100000);
      // total ejecutado = 165.000 + 200.000 + 15.000 + 100.000 + 0 (cuotas aún sin ejecutar)
      expect(num(s.real.executedTotal)).toBe(480000);
    });

    it('plannedPendingTotal = fijos y cuotas sin ejecutar (50.000 + 400.000)', async () => {
      const s = await summaryOf(
        `/api/v1/vehicles/${vehicleId}/monthly-summary?year=2035&month=3`,
      );
      expect(num(s.real.plannedPendingTotal)).toBe(450000);
    });

    it('rendimiento real del vehículo en el mes = 30 km/gal', async () => {
      const s = await summaryOf(
        `/api/v1/vehicles/${vehicleId}/monthly-summary?year=2035&month=3`,
      );
      expect(num(s.realKmPerGallon)).toBe(30);
    });

    it('estimatedVsRealVariable: estimated = estimado de trayectos, real = tanqueos + mantenimiento + extras, difference = real − estimated', async () => {
      const s = await summaryOf(
        `/api/v1/vehicles/${vehicleId}/monthly-summary?year=2035&month=3`,
      );
      const { estimated, real, difference } = s.estimatedVsRealVariable;
      expect(num(estimated)).toBeCloseTo(20824.24, 1);
      expect(num(real)).toBe(380000); // 165.000 + 200.000 + 15.000
      expect(num(difference)).toBeCloseTo(380000 - 20824.24, 1);
    });

    it('realVariableCostPerKm = real variable / km de trayectos (380.000 / 40 = 9.500)', async () => {
      const s = await summaryOf(
        `/api/v1/vehicles/${vehicleId}/monthly-summary?year=2035&month=3`,
      );
      expect(num(s.realVariableCostPerKm)).toBeCloseTo(9500, 2);
    });

    it('GET /vehicles/monthly-summary incluye a los activos y no al archivado', async () => {
      const list = await summaryOf('/api/v1/vehicles/monthly-summary?year=2035&month=3');
      const ids = (list as any[]).map((s) => s.vehicle.id);
      expect(ids).toContain(vehicleId);
      expect(ids).not.toContain(archivedId);
    });

    it('un mes sin movimientos devuelve ceros (no 404)', async () => {
      const s = await summaryOf(
        `/api/v1/vehicles/${vehicleId}/monthly-summary?year=2035&month=11`,
      );
      expect(s.trips.count).toBe(0);
      expect(num(s.real.executedTotal)).toBe(0);
      expect(s.realVariableCostPerKm).toBeNull(); // sin km en el mes
    });

    it.each(['year=2035', 'month=3', 'year=2035&month=13', 'year=abc&month=3'])(
      'query inválida (%s) -> 400',
      async (q) => {
        const res = await get(`/api/v1/vehicles/${vehicleId}/monthly-summary?${q}`);
        expect(res.status).toBe(400);
      },
    );

    it('resumen de un vehículo inexistente -> 404', async () => {
      await get(`/api/v1/vehicles/${ID_FAKE}/monthly-summary?year=2035&month=3`).expect(
        404,
      );
    });
  });

  // ═══ AC-16 ════════════════════════════════════════════════════════════════
  describe('AC-16: borrar un vehículo (cascada de registros, Expense conservados)', () => {
    it('elimina trayectos, tanqueos, catálogo y registros; sus Expense quedan con vehicleId = null', async () => {
      await setFuelPrice('diesel', 16000, '2033-01-01');
      const v = await mustCreateVehicle();
      await seedCatalog(v.id);
      const trip = (
        await createTrip(v.id, {
          date: dateIn(2033, 9, 5),
          tollsAmount: 4000,
        }).expect(201)
      ).body.data;
      const refuel = (
        await createRefuel(v.id, { date: dateIn(2033, 9, 6), odometer: 100 }).expect(201)
      ).body.data;
      const record = (
        await createRecord(v.id, { date: dateIn(2033, 9, 7) }).expect(201)
      ).body.data;
      const fixed = (
        await post('/api/v1/finances/expenses', {
          description: '[E2E-041] Seguro',
          type: 'basico',
          amount: 70000,
          date: dateIn(2033, 9, 8),
          vehicleId: v.id,
        }).expect(201)
      ).body.data;
      const expenseIds = [
        trip.extrasExpenseId,
        refuel.expenseId,
        record.expenseId,
        fixed.id,
      ];
      const budgetId = fixed.budget.id;

      const d = await del(`/api/v1/vehicles/${v.id}`);
      expect(d.status).toBe(204);
      await get(`/api/v1/vehicles/${v.id}`).expect(404);
      for (const sub of [
        'trips',
        'refuels',
        'maintenance-items',
        'maintenance-records',
      ]) {
        const res = await get(`/api/v1/vehicles/${v.id}/${sub}`);
        expect(res.status).toBe(404);
      }

      // Los Expense siguen en su presupuesto, sin vehículo.
      for (const id of expenseIds) {
        const exp = (await getExpense(id).expect(200)).body.data;
        expect(exp.vehicle ?? null).toBeNull();
        expect(exp.budget?.id).toBe(budgetId);
      }
    });
  });
});
