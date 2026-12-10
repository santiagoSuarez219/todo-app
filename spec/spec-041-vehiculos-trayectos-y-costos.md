# spec-041 — [DONE] Vehículos: trayectos, calculadora de costo y precios variables

> Estado inicial obligatorio: `[NOT STARTED]`.
> Actualizar a `[IN PROGRESS]`, `[TESTING]` o `[DONE]` según avance.

## Contexto

El usuario va a adquirir un vehículo y quiere reflejar en la app lo que le cuesta.

**Gastos fijos — ya cubiertos por el modelo actual (sin cambios de este spec):**

| Gasto | Dónde vive hoy |
|---|---|
| Cuota del crédito | `Debt` → cuotas materializadas en el presupuesto (spec-026) |
| Seguro mensual | Gasto planeado del presupuesto; se copia al duplicar el mes (spec-020/040) |
| SOAT, tecnomecánica, impuesto (anuales) | Gasto planeado en el mes de vencimiento, o `SavingsGoal` para provisionarlos mes a mes (spec-039) |
| Recordatorio de vencimientos | `Activity` tipo `REMINDER` con recurrencia `YEARLY` |

Lo que **falta** es: (a) poder ver el costo total del vehículo por mes (hoy los
gastos no tienen categoría) y (b) los **gastos variables**: gasolina y desgaste
según el recorrido, con precios que cambian (gasolina, repuestos).

**Objetivo:** un módulo de vehículos que registre trayectos diarios con su costo
**estimado**, calcule el costo de un recorrido antes de hacerlo (km + minutos →
detecta trancón), registre los gastos **reales** (tanqueos, mantenimientos,
peajes/parqueadero) en el presupuesto, y permita editar los precios variables.

## Decisiones tomadas con el usuario (2026-12-10)

1. **Trayecto = estimado.** El costo de un trayecto (gasolina + desgaste) se
   guarda en el trayecto como informe; **no** crea `Expense`. El gasto real lo
   crean los **tanqueos** y los **mantenimientos realizados**, evitando contar
   dos veces la gasolina.
2. **Trancón: dos rendimientos por vehículo** (km/galón en trancón y en flujo
   libre), interpolados por velocidad promedio (`km ÷ min/60`) entre dos umbrales
   configurables (default 15 km/h y 60 km/h).
3. **Mantenimiento: catálogo por intervalo** por vehículo (ítem, intervalo km,
   precio). Desgaste/km = Σ precio ÷ intervalo. Los trayectos guardan un
   *snapshot* de los precios usados: cambiar un precio no altera trayectos ya
   registrados.
4. **Peajes/parqueadero** por trayecto (opcionales) generan **un** `Expense`
   ejecutado real con la suma de ambos.
5. **Registro de tanqueos**: crea el `Expense` real, actualiza el precio vigente
   del combustible y permite calcular el rendimiento real entre tanqueos llenos.
6. **Varios vehículos.**
7. **Costo total del vehículo:** `Expense` gana `vehicleId` opcional (fijos como
   seguro/SOAT se asocian al vehículo) y `Vehicle` gana `debtId` opcional (las
   cuotas de su crédito se suman al resumen sin tocar `DebtsService`).
8. **Sin precio de combustible** → crear/editar un trayecto responde **400**
   (la calculadora sí responde, con costo de combustible `null` y warning).
   **Sin minutos** → se asume trancón (rendimiento de ciudad, el conservador).
9. **MCP con acceso completo sin borrados:** el agente `finanzas-personales`
   puede crear/editar vehículos, catálogo, trayectos, tanqueos, mantenimientos y
   precios, calcular costos y leer el resumen. No hay tools de borrado.

### Decisiones tomadas por defecto (recomendación de @architect — validar en la revisión del paquete)

- **D1.** Módulo nuevo `backend/src/vehicles/` (no submódulo de `finances/`).
- **D2.** Precio de combustible **por tipo** (`corriente | extra | diesel`),
  compartido entre vehículos.
- **D5.** Los `Expense` generados son `basico` por defecto; los DTO aceptan
  `expenseType?` (p. ej. `trabajo`) y `creditCardId?`.
- **D6.** El registro del vehículo es la fuente del consumo; el `Expense` la del
  dinero. Editar el registro propaga monto/fecha/descripción a su `Expense` (sin
  moverlo de presupuesto, regla T3 de spec-040). Editar el `Expense` desde el
  presupuesto **no** se propaga de vuelta. Borrar el registro borra su
  `Expense`; borrar el `Expense` deja el registro con `expenseId = null`.
- **D7.** Editar km/minutos de un trayecto recalcula con su snapshot, salvo
  `recalculateWithCurrentPrices: true`.
- **D8.** Ruta frontend `/vehicles` **fuera** de `FinancesLayout` (usable en
  móvil). Entrada en Sidebar (bloque Finanzas) y en `FinancesDashboard`. El
  Tabbar móvil gana la entrada "Vehículos" (cambio aprobado por el usuario el
  2026-12-10, durante la implementación: sin ella no había cómo llegar a la
  sección desde el celular).
- El rendimiento real de los tanqueos **solo se muestra** como comparación; no
  reescribe los rendimientos configurados.
- `updateCatalogPrice` al registrar un mantenimiento: default `false` en la API,
  checkbox marcado por defecto en la UI.
- El odómetro es obligatorio en todos los tanqueos (llenos y parciales).

## Alcance

**Incluye**
- CRUD de vehículos (archivar con `isActive`).
- Precios de combustible por tipo, editables.
- Catálogo de mantenimiento por vehículo, editable.
- Calculadora de costo (no persiste) con opción "Guardar como trayecto".
- CRUD de trayectos con costo estimado y snapshot; peajes/parqueadero → `Expense`.
- CRUD de tanqueos → `Expense`, actualización de precio, rendimiento real.
- CRUD de mantenimientos realizados → `Expense`, actualización opcional del precio del catálogo.
- `Expense.vehicleId` (selector y chip en el presupuesto) y `Vehicle.debtId`.
- Resumen mensual por vehículo: estimado vs real, fijos y cuotas.
- Tools MCP en `todo-api` y actualización de docs del agente `finanzas-personales`.

**No incluye** (→ `spec/backlog.md`)
- Alertas de "próximo mantenimiento" (último odómetro + intervalo).
- Tabla de historial de precios de combustible.
- Vehículos eléctricos (kWh).
- Importar trayectos desde GPS / Google Maps.
- Bloqueo bidireccional entre `Expense` y su registro de vehículo.
- `vehicleId` en metas de ahorro.

## Impacto en el sistema

- **Backend:** módulo nuevo `src/vehicles/` (6 entidades, 2 utilidades puras de
  cálculo, servicios, controladores). En `finances/`: `Expense.vehicleId`
  (entidad, DTOs, filtro, serialización, duplicados). `app.module.ts`,
  `mcp.module.ts`, `mcp.service.ts`.
- **Base de datos:** una migración `AddVehicles` (tablas, enum compartido
  `fuel_type_enum`, FK `expenses.vehicleId`). Solo crea objetos; sin backfill.
- **Frontend:** `pages/vehicles/`, `components/vehicles/`, `hooks/vehicles/`,
  `services/vehicles/`, `lib/vehicles.ts`, tipos; rutas en `App.tsx`; Sidebar,
  `FinancesDashboard`; selector/chip de vehículo en `PlannedExpenseForm`,
  `ExpenseForm` y `BudgetExpensesTable`; invalidaciones en `useExpenses`.
- **Docs:** `backend/CLAUDE.md`, `frontend/CLAUDE.md`, `frontend/DESIGN.md`,
  `CLAUDE.md` raíz, `docs/mcps/`.

### Modelo de datos

**Enum** `FuelType` (`src/common/enums/fuel-type.enum.ts`): `corriente | extra | diesel`.
Nombre en BD compartido `fuel_type_enum` (`enumName` en las 3 entidades que lo usan).

**`vehicles`**
| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| name | varchar(100) | |
| plate | varchar(10) NULL | |
| fuelType | `fuel_type_enum` | |
| cityKmPerGallon | decimal(6,2) | rendimiento en trancón, CHECK > 0 |
| highwayKmPerGallon | decimal(6,2) | rendimiento fluido, CHECK > 0 |
| congestionSpeedKmh | decimal(5,1) DEFAULT 15 | CHECK > 0 |
| freeFlowSpeedKmh | decimal(5,1) DEFAULT 60 | CHECK > congestionSpeedKmh |
| initialOdometer | int NULL | CHECK ≥ 0 |
| debtId | uuid NULL | FK → debts `ON DELETE SET NULL` |
| isActive | boolean DEFAULT true | |
| notes | text NULL | |
| createdAt / updatedAt | | |

**`fuel_prices`**: id; `fuelType` UNIQUE; `pricePerGallon` decimal(10,2) CHECK > 0;
`effectiveDate` date; `source` varchar(10) CHECK in (`manual`,`refuel`); timestamps.

**`vehicle_maintenance_items`**: id; `vehicleId` FK CASCADE; `name` varchar(120);
`intervalKm` int CHECK > 0; `price` decimal(12,2) CHECK ≥ 0; `isActive` DEFAULT true;
`notes` NULL; timestamps.

**`vehicle_trips`**: id; `vehicleId` FK CASCADE; `date`; `description` varchar(255);
`origin`/`destination` varchar(120) NULL; `distanceKm` decimal(8,2) CHECK > 0;
`durationMinutes` int NULL CHECK ≥ 0;
*snapshot* `fuelType`, `fuelPricePerGallon`, `cityKmPerGallon`, `highwayKmPerGallon`,
`congestionSpeedKmh`, `freeFlowSpeedKmh`, `wearCostPerKm` decimal(12,4);
*resultado* `avgSpeedKmh` NULL, `effectiveKmPerGallon`, `gallonsEstimated` decimal(8,3),
`fuelCost`, `wearCost`, `estimatedCost` decimal(12,2);
`tollsAmount`/`parkingAmount` decimal(12,2) NULL CHECK ≥ 0;
`extrasExpenseId` uuid NULL UNIQUE FK → expenses `SET NULL`; índice `(vehicleId, date)`.

**`vehicle_refuels`**: id; `vehicleId` FK CASCADE; `date`; `odometer` int CHECK ≥ 0;
`gallons` decimal(8,3) CHECK > 0; `pricePerGallon` decimal(10,2) CHECK > 0;
`totalAmount` decimal(12,2) CHECK > 0; `isFullTank` DEFAULT true; `station` NULL;
`expenseId` uuid NULL UNIQUE FK → expenses `SET NULL`; índice `(vehicleId, odometer)`.

**`vehicle_maintenance_records`**: id; `vehicleId` FK CASCADE; `itemId` FK → items
`SET NULL` NULL; `date`; `odometer` int NULL CHECK ≥ 0; `description` varchar(255);
`amount` decimal(12,2) CHECK > 0; `notes` NULL; `expenseId` uuid NULL UNIQUE FK `SET NULL`.

**`expenses`**: `+ vehicleId uuid NULL` FK → vehicles `ON DELETE SET NULL`, índice
`IDX_expenses_vehicleId`. Regla de servicio: `vehicleId` en un `ahorro/aporte` → 400.

### Fórmula de costo (`src/vehicles/trip-cost.util.ts`, función pura)

Entradas: `km > 0`, `min ≥ 0 | null`, `Ec` (trancón), `Eh` (fluido), `Vc`, `Vf`,
`P` (precio/galón, puede faltar), catálogo activo `{precio_i, intervalo_i}`.

1. `v = km / (min/60)` si `min > 0`; si no, `v = null`.
2. `t = clamp((v − Vc) / (Vf − Vc), 0, 1)`; si `v = null` → `t = 0` (trancón).
3. `E = Ec + t·(Eh − Ec)`.
4. `galones = km / E`; `combustible = galones · P`.
5. `desgasteKm = Σ activos (precio_i / intervalo_i)`; `desgaste = km · desgasteKm`.
6. `estimado = combustible + desgaste`; `costoKm = estimado / km`.

Precisión completa; redondeo solo al persistir/responder (COP 2 decimales,
galones 3, desgasteKm 4). `speedBand`: `congested` (t = 0 con v conocida),
`free_flow` (t = 1), `mixed`, `unknown` (v null).

| Caso borde | Comportamiento |
|---|---|
| `min` = 0 o ausente | `Ec`, warning `NO_DURATION`, `speedBand: unknown` |
| `km ≤ 0` | 400 (calculadora y trayecto) |
| `Ec = Eh` | E constante |
| v fuera de [Vc, Vf] | t limitado a 0 / 1 |
| Catálogo vacío / todo inactivo | desgaste 0, warning `EMPTY_MAINTENANCE_CATALOG` |
| Sin precio de combustible | Calculadora: `fuelCost`, `estimatedCost`, `costPerKm` = null + `NO_FUEL_PRICE` (galones sí); acepta override `fuelPricePerGallon` no persistido. Trayecto: **400** |
| Vehículo inactivo | 400 al crear trayecto/tanqueo; la calculadora funciona |

### Rendimiento real (`src/vehicles/refuel-efficiency.util.ts`, función pura)

Tanqueos ordenados por odómetro. Por cada tanqueo **lleno** B con un lleno previo
A: `km = B.odo − A.odo`, `gal = Σ galones de r con A.odo < r.odo ≤ B.odo`
(incluye parciales intermedios y B). `realKmPerGallon = km / gal`; se omite si
km ≤ 0 o gal = 0. El primer lleno no cierra tramo. Promedio del vehículo =
Σkm / Σgal de los tramos cerrados.

**Validaciones de tanqueo:** odómetro monótono respecto a las fechas de los demás
tanqueos (400 si no); `pricePerGallon` opcional (se deriva `totalAmount / gallons`);
actualiza `fuel_prices[fuelType]` (`source: refuel`) solo si `date ≥ effectiveDate` vigente.

### Endpoints (prefijo `/api/v1`, JWT)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/vehicles?includeInactive=` | Lista con derivados: `currentOdometer`, `wearCostPerKm`, `currentFuelPrice`, `realKmPerGallon` |
| GET/POST/PATCH/DELETE | `/vehicles[/:id]` | CRUD. DELETE en cascada; sus `Expense` quedan con `vehicleId = null` |
| GET | `/vehicles/monthly-summary?year=&month=` | Resumen de todos los activos (declarado antes de `:id`) |
| GET | `/vehicles/:id/monthly-summary?year=&month=` | Resumen de uno |
| POST | `/vehicles/:id/trip-estimate` | Calculadora `{distanceKm, durationMinutes?, fuelPricePerGallon?}` — no persiste |
| GET | `/fuel-prices` | Precios vigentes |
| PUT | `/fuel-prices/:fuelType` | Upsert manual `{pricePerGallon, effectiveDate?}` |
| GET/POST/PATCH/DELETE | `/vehicles/:id/maintenance-items[/:itemId]` | Catálogo |
| GET/POST/PATCH/DELETE | `/vehicles/:id/trips[/:tripId]` | Trayectos; GET con `year`, `month`, `page`, `limit`; PATCH con `recalculateWithCurrentPrices?` |
| GET/POST/PATCH/DELETE | `/vehicles/:id/refuels[/:refuelId]` | Tanqueos (cada uno con `realKmPerGallon \| null`) |
| GET/POST/PATCH/DELETE | `/vehicles/:id/maintenance-records[/:recordId]` | Mantenimientos realizados; POST con `updateCatalogPrice?` |

Un sub-recurso que no pertenece a `:id` → 404. `/finances/expenses`: `vehicleId?`
en POST/PATCH (`null` desvincula), filtro `?vehicleId=`, respuesta con
`vehicle: {id, name} | null`; `expenses.duplicate` y `budgets.duplicate` lo conservan.

**Resumen mensual** (`VehicleMonthlySummary`): trayectos por `date`; `Expense`
por presupuesto del mes (`applyMonthScope`).

```
{ vehicle:{id,name}, year, month,
  trips:{ count, distanceKm, estimatedFuelCost, estimatedWearCost, estimatedCost },
  real:{ refuels:{count, gallons, total}, maintenance:{count,total}, tripExtras:{total},
         fixed:{ plannedTotal, executedTotal }, debtInstallments:{ plannedTotal, executedTotal },
         executedTotal, plannedPendingTotal },
  realVariableCostPerKm: number|null,
  realKmPerGallon: number|null,
  estimatedVsRealVariable: { estimated, real, difference } }
```

`fixed` = `Expense` con `vehicleId` del mes **no** vinculados a tanqueo,
mantenimiento ni extras (sin doble conteo), excluyendo `ahorro/aporte`.
`debtInstallments` = `Expense` con `debtId = vehicle.debtId` del mes.

### Contratos precisados (cierre de ambigüedades de @tester y @mcp-builder)

**Utilidades puras** (las pruebas unitarias ya codifican este contrato):
- `trip-cost.util.ts` exporta `calculateTripCost(input: TripCostInput): TripCostResult`.
  - `TripCostInput`: `distanceKm`, `durationMinutes?: number | null`, los 4 parámetros del vehículo, `fuelPricePerGallon?: number | null` y `maintenanceItems: {price, intervalKm, isActive?}[]`. Un ítem sin `isActive` cuenta como activo.
  - `TripCostResult`: `avgSpeedKmh | null`, `speedBand`, `interpolationFactor`, `effectiveKmPerGallon`, `gallons`, `wearCostPerKm`, `fuelCost | null`, `wearCost`, `estimatedCost | null`, `costPerKm | null`, `warnings[]`.
  - Lanza `Error` si `distanceKm ≤ 0` o no es finito. El DTO ya lo rechaza con `@IsPositive` (400).
- `refuel-efficiency.util.ts` exporta `computeRefuelEfficiency(refuels: {id, odometer, gallons, isFullTank}[])`.
  - Devuelve `{ byRefuelId: Record<id, number|null>, segments[], averageKmPerGallon | null }`, con 2 decimales.
  - No muta la entrada.

**Respuestas y códigos HTTP**
- `POST /vehicles/:id/trip-estimate` responde **200** (`@HttpCode(200)`, no persiste) con `TripCostResult` más `fuelPricePerGallon` (el usado) y `fuelPriceSource: 'current' | 'override' | null`. Los galones se llaman `gallons` en la estimación y `gallonsEstimated` en el trayecto persistido.
- `PUT /fuel-prices/:fuelType` responde **200**. Sin `effectiveDate`, usa la fecha de hoy.
- Los `POST` de creación responden 201 y los `DELETE` 204. Los decimales salen como `number`, normalizados en el servicio.
- Un sub-recurso ajeno a `:id` responde **404** en `GET`, `PATCH` y `DELETE`.
- Query inválida (`year`/`month` fuera de rango o ausentes en el resumen) → **400**.

**Reglas**
- **Odómetro:** se permite que sea igual al anterior (monótono no decreciente). Solo es 400 si contradice el orden por fecha.
- **`updateCatalogPrice: true` sin `itemId`:** 400. Un `itemId` inexistente o de otro vehículo: 404.
- **Vehículo inactivo:** crear trayectos o tanqueos → 400. Editar o borrar registros existentes y crear mantenimientos sí se permite (el carro puede estar archivado mientras se vende y repara).
- **`expenseType`** de los registros generados: `basico | lujo | trabajo`. Default `basico`; `ahorro` y `pago_deuda` → 400.
- **`Expense.vehicleId`:**
  - Un vehículo inexistente → **404**.
  - En un gasto `ahorro`/`aporte`, tanto en `POST` como en `PATCH` → **400**.
  - **Cambiar o quitar `vehicleId` de un `Expense` generado** por un tanqueo, mantenimiento o extras → **400**, igual que los aportes materializados de metas, para que no se salga del resumen. Su monto, fecha y ejecución sí se pueden editar (D6).
- **PATCH de vehículo:** `plate`, `initialOdometer`, `debtId` y `notes` aceptan `null`. En el resto de los campos, `null` → 400.
- **Listados** de `refuels` y `maintenance-records`: los mismos filtros que `trips` (`year`, `month`, `page`, `limit`).
- **`GET /vehicles/monthly-summary`:** array de `VehicleMonthlySummary` con solo los vehículos activos.

**Resumen mensual, definiciones**
- `fixed.plannedTotal` = Σ `plannedAmount` de los fijos del mes, estén o no ejecutados. `fixed.executedTotal` = Σ `amount`. Lo mismo para `debtInstallments`.
- `real.executedTotal` = tanqueos + mantenimiento + extras + `fixed.executedTotal` + `debtInstallments.executedTotal`.
- `real.plannedPendingTotal` = Σ `plannedAmount` de los fijos y cuotas del mes **sin** ejecutar.
- `estimatedVsRealVariable`:
  - `estimated` = `trips.estimatedCost`;
  - `real` = tanqueos + mantenimiento + extras;
  - `difference` = `real − estimated`.
- `realVariableCostPerKm` = `estimatedVsRealVariable.real ÷ trips.distanceKm` del mes; `null` si no hay km.
- `plannedPendingTotal` **incluye** las cuotas de la deuda vinculada que no se han ejecutado.
- Peajes y parqueadero **no** forman parte de `estimatedCost` del trayecto. Cuentan una sola vez, en `real.tripExtras`.
- La regla de `expenseType` (`ahorro`/`pago_deuda` → 400) aplica a los tres registros generadores: tanqueo, mantenimiento y extras de trayecto.
- Los listados filtran por la `date` del registro. El bloqueo de `vehicleId` en gastos generados cubre tanto cambiarlo a otro vehículo como quitarlo (`null`).

**Pruebas:** el e2e usa SQL directo (`dataSource.query`) **solo** sobre `fuel_prices`. Lo hace para montar la precondición "tipo sin precio" y para restaurar los precios previos, porque no hay endpoint de borrado de precios. No es limpieza de datos de usuario: es el *fixture* del test. Requiere aprobación junto con el paquete.

## Evaluación MCP

**¿Aplica MCP?** Sí. Las tres primeras preguntas de la tabla de `CLAUDE.md` son afirmativas: hay datos de consulta (vehículos, trayectos, resumen), acciones que un agente debe poder ejecutar (registrar tanqueos, mantenimientos y trayectos, ajustar precios) y ya existe `todo-api` con el dominio financiero relacionado.

- **Decisión:** extender `todo-api` (no crear un MCP nuevo). Los gastos del vehículo viven en el presupuesto y el agente que los gestiona es `finanzas-personales`.
- **Alcance de acceso (decisión 9):** acceso completo **sin borrados**. Ninguna tool `delete_*` nueva; el archivado se hace con `isActive: false` (vehículo e ítems de catálogo). El borrado de vehículos, trayectos, tanqueos, mantenimientos e ítems queda solo en REST/UI.
- **Cableado:** `VehiclesModule` debe **exportar** sus servicios; `McpModule` lo importa (`mcp.module.ts`) y `McpService` los inyecta en el constructor. Nuevo método privado `registerVehicleTools(server)` llamado desde `createServer()` después de `registerSavingsTools`.
- **System prompt afectado:** `docs/mcps/finanzas-personales.system-prompt.md` y `docs/mcps/finanzas-personales.capacidades.md` (detalle abajo); `docs/mcps/README.md` (inventario). `asistente-personal.system-prompt.md` **no cambia**.
- **Fase de MCP en este spec:** Fase 6.

### Convenciones de implementación (alineadas con `mcp.service.ts`)

- Nombres `verbo_sustantivo` en snake_case (`list_`, `get_`, `create_`, `update_`). Sin prefijo `vehicle_` en las tools de catálogo y mantenimiento para respetar los nombres citados en AC-19.
- Tools de solo lectura con firma simple: `server.tool(name, description, rawShape, handler)`. Tools con validación cruzada (`.refine`) y todas las de escritura con muchos campos: `server.registerTool` + `z.object({...}).strict()`, como `create_expense`.
- Identificadores: `id` en `get_vehicle`/`update_vehicle` (como `get_*`/`update_*` del resto del servidor); en sub-recursos, `vehicleId` + el id del hijo (`itemId`, `tripId`, `refuelId`, `recordId`). El servicio responde 404 si el hijo no pertenece al vehículo (spec, sección Endpoints). Registrar estos nombres en la tabla de "Trampas conocidas" del anexo.
- Fechas: `z.string().date()` (`YYYY-MM-DD`), como `paymentDate`. UUID: `z.string().uuid()`. Montos en COP: `z.number()` con `.positive()` (o `.min(0)` donde el DTO admite 0).
- Campos que el PATCH admite limpiar son `.nullable().optional()` (`null` = borrar).
- Cada handler: `try { return ok(await servicio.metodo(dto)) } catch (e) { return err(e) }`. Los 400/404/409 de servicio llegan como `isError: true` (helper `err`).
- Tipado: castear a los DTO reales (`as CreateVehicleDto`) en lugar de `as any`; si se usa `any` por inevitable, documentarlo con `// TODO: type this`.
- Los parámetros y rangos de abajo se copian de los DTO de las Fases 2-4: si el DTO cambia, cambia el schema Zod.

### Tabla de tools (20 nuevas)

`*` = obligatorio. Tipo: L = lectura, E = escritura.

| Tool | Tipo | Parámetros | Invoca (endpoint) | Notas |
|---|---|---|---|---|
| `list_vehicles` | L | `includeInactive?` boolean (default false) | `VehiclesService.findAll` (`GET /vehicles`) | Cada vehículo con `currentOdometer`, `wearCostPerKm`, `currentFuelPrice`, `realKmPerGallon` |
| `get_vehicle` | L | `id*` uuid | `VehiclesService.findOne` (`GET /vehicles/:id`) | Mismos derivados que el listado. El catálogo se lee con `list_maintenance_items` |
| `create_vehicle` | E | `name*` (1-100), `plate?` (≤10), `fuelType*` (`corriente\|extra\|diesel`), `cityKmPerGallon*` (>0), `highwayKmPerGallon*` (>0), `congestionSpeedKmh?` (>0, default 15), `freeFlowSpeedKmh?` (> congestión, default 60), `initialOdometer?` int ≥0, `debtId?` uuid, `notes?` | `VehiclesService.create` (`POST /vehicles`) | `.refine`: si vienen ambos umbrales, `freeFlow > congestion`. `debtId` debe existir (buscar con `list_debts`) |
| `update_vehicle` | E | `id*` + cualquiera de los de `create_vehicle`, más `isActive?` boolean. Nullable: `plate`, `initialOdometer`, `debtId`, `notes` | `VehiclesService.update` (`PATCH /vehicles/:id`) | `isActive: false` archiva (es el único "borrado" disponible). `debtId: null` desvincula la deuda. El servicio valida `freeFlow > congestion` contra los valores fusionados |
| `list_fuel_prices` | L | — | `FuelPricesService.findAll` (`GET /fuel-prices`) | Solo los tipos con precio registrado: `{fuelType, pricePerGallon, effectiveDate, source}` |
| `update_fuel_price` | E | `fuelType*` enum, `pricePerGallon*` >0, `effectiveDate?` date (default hoy) | `FuelPricesService.upsert` (`PUT /fuel-prices/:fuelType`) | Upsert manual (`source: manual`); lo usan todos los vehículos de ese combustible. No afecta trayectos ya guardados |
| `list_maintenance_items` | L | `vehicleId*` | `VehicleMaintenanceService.findAll` (`GET /vehicles/:id/maintenance-items`) | Incluye ítems inactivos (`isActive`) |
| `create_maintenance_item` | E | `vehicleId*`, `name*` (1-120), `intervalKm*` int >0, `price*` ≥0, `isActive?`, `notes?` | `VehicleMaintenanceService.create` (`POST .../maintenance-items`) | Suma a `wearCostPerKm` (precio ÷ intervalo) |
| `update_maintenance_item` | E | `vehicleId*`, `itemId*`, `name?`, `intervalKm?`, `price?`, `isActive?`, `notes?` (nullable) | `VehicleMaintenanceService.update` (`PATCH .../maintenance-items/:itemId`) | Cambiar `price`/`intervalKm` no altera trayectos guardados (snapshot). `isActive: false` lo excluye del desgaste |
| `estimate_trip_cost` | L | `vehicleId*`, `distanceKm*` >0, `durationMinutes?` int ≥0, `fuelPricePerGallon?` >0 (override no persistido) | Servicio de la calculadora (`POST /vehicles/:id/trip-estimate`) | **No persiste nada** (por eso es lectura aunque sea POST). Funciona con vehículos inactivos. Sin precio: costos `null` + warning `NO_FUEL_PRICE`. Devuelve warnings (`NO_DURATION`, `EMPTY_MAINTENANCE_CATALOG`, `NO_FUEL_PRICE`), `speedBand`, `effectiveKmPerGallon`, galones, `fuelCost`, `wearCost`, `estimatedCost`, `costPerKm` |
| `list_vehicle_trips` | L | `vehicleId*`, `year?`, `month?` (1-12), `page?`, `limit?` (≤100) | `VehicleTripsService.findAll` (`GET /vehicles/:id/trips`) | Trayecto con snapshot y costos estimados |
| `create_vehicle_trip` | E | `vehicleId*`, `date*`, `description*` (1-255), `distanceKm*` >0, `durationMinutes?` int ≥0, `origin?`, `destination?` (≤120), `tollsAmount?` ≥0, `parkingAmount?` ≥0, `expenseType?` (`basico\|lujo\|trabajo`), `creditCardId?` uuid | `VehicleTripsService.create` (`POST .../trips`) | Guarda snapshot y estimado; **no** crea `Expense` salvo que peajes + parqueadero > 0 (entonces **uno**, ejecutado, en el presupuesto del mes). 400 sin precio de combustible o con vehículo inactivo. `expenseType`/`creditCardId` solo aplican al `Expense` de extras. **No** acepta `fuelPricePerGallon` (el override es solo de la calculadora) |
| `update_vehicle_trip` | E | `vehicleId*`, `tripId*`, `date?`, `description?`, `distanceKm?`, `durationMinutes?`, `origin?`, `destination?`, `tollsAmount?`, `parkingAmount?`, `expenseType?`, `creditCardId?`, `recalculateWithCurrentPrices?` boolean. Nullable: `durationMinutes`, `origin`, `destination`, `tollsAmount`, `parkingAmount` | `VehicleTripsService.update` (`PATCH .../trips/:tripId`) | Recalcula con el snapshot salvo `recalculateWithCurrentPrices: true` (D7). Llevar peajes+parqueadero a 0/`null` elimina el `Expense` de extras (AC-8): es el único borrado implícito del MCP |
| `list_vehicle_refuels` | L | `vehicleId*`, `year?`, `month?`, `page?`, `limit?` | `VehicleRefuelsService.findAll` (`GET .../refuels`) | Cada tanqueo con `realKmPerGallon` (`null` si no cierra tramo); el rendimiento se calcula sobre todo el historial, no sobre el filtro |
| `create_vehicle_refuel` | E | `vehicleId*`, `date*`, `odometer*` int ≥0, `gallons*` >0, `totalAmount*` >0, `pricePerGallon?` >0 (si falta = `totalAmount ÷ gallons`), `isFullTank?` (default true), `station?`, `expenseType?`, `creditCardId?` | `VehicleRefuelsService.create` (`POST .../refuels`) | Crea el `Expense` ejecutado por `totalAmount` y actualiza `fuel_prices` si `date ≥ effectiveDate` vigente. 400 si el odómetro es inconsistente con otras fechas o el vehículo está inactivo |
| `update_vehicle_refuel` | E | `vehicleId*`, `refuelId*`, `date?`, `odometer?`, `gallons?`, `totalAmount?`, `pricePerGallon?`, `isFullTank?`, `station?` (nullable), `expenseType?`, `creditCardId?` | `VehicleRefuelsService.update` (`PATCH .../refuels/:refuelId`) | Propaga monto/fecha/descripción a su `Expense` sin moverlo de presupuesto (D6) |
| `list_maintenance_records` | L | `vehicleId*`, `year?`, `month?`, `page?`, `limit?` | `VehicleMaintenanceRecordsService.findAll` (`GET .../maintenance-records`) | |
| `create_maintenance_record` | E | `vehicleId*`, `date*`, `description*` (1-255), `amount*` >0, `itemId?` uuid, `odometer?` int ≥0, `notes?`, `updateCatalogPrice?` boolean (default false), `expenseType?`, `creditCardId?` | `VehicleMaintenanceRecordsService.create` (`POST .../maintenance-records`) | Crea el `Expense` ejecutado. `.refine`: `updateCatalogPrice: true` exige `itemId`. Con ambos, el precio del ítem pasa a `amount` |
| `update_maintenance_record` | E | `vehicleId*`, `recordId*`, `date?`, `description?`, `amount?`, `itemId?` (nullable), `odometer?` (nullable), `notes?` (nullable), `expenseType?`, `creditCardId?` | `VehicleMaintenanceRecordsService.update` (`PATCH .../maintenance-records/:recordId`) | Propaga al `Expense` (D6). No expone `updateCatalogPrice` (solo existe en el POST) |
| `get_vehicle_monthly_summary` | L | `year*` int 2000-2100, `month*` 1-12, `vehicleId?` uuid | `VehicleSummaryService` (`GET /vehicles/:id/monthly-summary` si hay `vehicleId`; `GET /vehicles/monthly-summary` si no) | Un solo tool para ambos endpoints. Devuelve `VehicleMonthlySummary` (estimado vs real, sin doble conteo) |

Total tras la fase: **71 + 20 = 91** tools; las financieras pasan de 44 a **64** (las de vehículo las consume `finanzas-personales`).

**Ajustes sobre la lista candidata:** se mantienen los 20 nombres de la lista candidata y se fijan sus parámetros; no se agregaron, quitaron ni renombraron tools. Se descartó una tool `list_*` genérica de gastos del vehículo: se cubre con `list_expenses` + `vehicleId`. No hay tool de "guardar calculadora como trayecto": el agente llama `estimate_trip_cost` y, si el usuario confirma, `create_vehicle_trip` (el servidor recalcula con precios vigentes).

### Cambios en las tools de gastos existentes

El `vehicleId` en `create_expense` y `update_expense` hay que agregarlo al `z.object(...).strict()`: sin eso, Zod lo rechaza con `Unrecognized key`.

| Tool | Cambio |
|---|---|
| `create_expense` | `vehicleId?: z.string().uuid()` — asocia el gasto a un vehículo (seguro, SOAT, impuesto, parqueadero manual…). 404/400 si el vehículo no existe; 400 con `type: 'ahorro'` y `savingsMovement: 'aporte'` (el spec prohíbe vehículo en aportes de ahorro). Se actualiza la descripción: el gasto de un tanqueo, mantenimiento o peaje **no** se crea con esta tool |
| `update_expense` | `vehicleId?: z.string().uuid().nullable()` — `null` desvincula del vehículo. Mismas validaciones. La descripción advierte que editar un gasto vinculado a un tanqueo/mantenimiento **no** se propaga de vuelta al registro (D6): para cambiar monto/fecha de esos, usar `update_vehicle_refuel` / `update_maintenance_record` |
| `list_expenses` | `vehicleId?: z.string().uuid()` (filtro, se combina con los demás). Descripción: cada gasto trae `vehicle` (`{id, name}` o `null`). Requiere el campo en `ExpensesQueryDto` (Fase 4) |
| `get_expense`, `get_budget`, `duplicate_expense`, `duplicate_budget` | Solo descripción: la respuesta incluye `vehicle`; los duplicados conservan `vehicleId` |
| `delete_expense` | Sin cambio de firma. Descripción: si el gasto está vinculado a un tanqueo/mantenimiento/extras, el registro queda con `expenseId = null` y deja de contarse como gasto real (AC-13) |

### Qué debe decir el system prompt (`finanzas-personales.system-prompt.md`)

Cambios a aplicar en la Fase 6 (no se editan ahora):

1. **Intro y "Tu rol":** agregar vehículos a lo que gestiona y una capacidad nueva "Costos de vehículo" (estimar trayectos, registrar tanqueos y mantenimientos, mantener precios, leer el resumen mensual).
2. **Modelo de datos:** nueva sección "Vehículos" con `Vehicle`, precios de combustible por tipo, catálogo de mantenimiento, trayecto (estimado con snapshot), tanqueo, mantenimiento realizado, y el campo `vehicleId` en la tabla de gastos (con `null` = sin vehículo; `vehicle` en respuestas).
3. **Herramientas disponibles:** nueva subsección "Vehículos y costos" con las 20 tools agrupadas (vehículos, precios, catálogo, calculadora, trayectos, tanqueos, mantenimientos, resumen) y actualizar las filas de `list_expenses`, `create_expense`, `update_expense` con `vehicleId`.
4. **Reglas de negocio (nueva sección "Vehículos", obligatorias):**
   - **Trayecto = estimado.** `create_vehicle_trip` guarda un informe de costo y **no crea gasto**. Nunca registrar además un `create_expense` por la gasolina de un trayecto.
   - **Lo real son tanqueos, mantenimientos y extras.** `create_vehicle_refuel` y `create_maintenance_record` ya crean el `Expense` ejecutado; peajes/parqueadero del trayecto generan **un** `Expense` con la suma. **No duplicar:** si registró un tanqueo, no crear también un gasto manual por lo mismo. Para un tanqueo/mantenimiento sin los datos (odómetro, galones), pedirlos; solo si el usuario no los tiene, usar `create_expense` con `vehicleId` y avisar que no cuenta para el rendimiento real.
   - **Sin precio de combustible:** `estimate_trip_cost` devuelve costos `null` + `NO_FUEL_PRICE`, y `create_vehicle_trip` falla (400). El agente debe **pedir el precio por galón al usuario** (o proponer uno consultado en la web y confirmarlo), llamar `update_fuel_price` y reintentar. Alternativa para solo calcular: `fuelPricePerGallon` en `estimate_trip_cost`.
   - **Sin minutos:** se asume trancón (rendimiento de ciudad, el conservador) con warning `NO_DURATION`; avisar al usuario de que el estimado es de techo y ofrecer recalcular si da la duración.
   - **Snapshot:** cambiar precios no altera trayectos guardados; usar `recalculateWithCurrentPrices: true` solo si el usuario lo pide.
   - **Tanqueos:** odómetro obligatorio y consistente con las fechas; `isFullTank` por defecto `true` (preguntar si fue parcial); el precio del combustible se actualiza solo con cada tanqueo reciente: no llamar `update_fuel_price` después. El `realKmPerGallon` es solo comparación: no reescribe los rendimientos; si difiere de forma sostenida, sugerir ajustar con `update_vehicle` (con confirmación).
   - **Mantenimiento:** `updateCatalogPrice` solo si el usuario quiere que el precio del catálogo quede igual al pagado; requiere `itemId`.
   - **Gastos fijos:** seguro, SOAT, impuesto y parqueadero fijo se registran con `create_expense` + `vehicleId`. Las cuotas del crédito ya son gastos de la deuda: se suman al resumen vinculando `debtId` al vehículo, **no** se recrean.
   - **`vehicleId` en gastos:** `null` desvincula; no aplica a aportes de ahorro; editar un gasto vinculado no actualiza el registro de origen.
   - **Estimado vs real:** es normal que difieran (el desgaste estimado es continuo; el mantenimiento real llega en pagos grandes). Explicarlo al presentar `get_vehicle_monthly_summary`.
   - **Vehículos inactivos:** archivar con `update_vehicle { isActive: false }`; la calculadora sigue funcionando, trayectos y tanqueos nuevos dan 400.
   - **Confirmar antes de escribir** cuando un dato sea ambiguo (¿ya ocurrió o es plan? ¿tipo `basico` o `trabajo`?). Buscar UUIDs con `list_vehicles`; nunca inferirlos.
5. **Flujos frecuentes:** "¿cuánto cuesta ir de A a B?" (estimate → ofrecer guardar), "tanqueé X" (refuel), "pagué el cambio de aceite" (record con `itemId`), "subió la gasolina" (`update_fuel_price`), "¿cuánto me cuesta el carro este mes?" (summary).
6. **"Lo que no puedes hacer":** no puedes borrar vehículos, ítems, trayectos, tanqueos ni mantenimientos (solo UI; para archivar usa `isActive: false`); no puedes borrar precios de combustible; no puedes editar la fórmula de costo; no hay alertas de próximo mantenimiento; solo combustibles `corriente|extra|diesel` (sin eléctricos).

### Qué debe decir el anexo (`finanzas-personales.capacidades.md`)

- Encabezado: actualizar el conteo (44 → 64 herramientas financieras, con vehículos), agregar la línea "Actualizado … (spec-041: vehículos, +20 tools) — pendiente verificar contra `tools/list` (`TC-MCP-041`)".
- Nueva sección "Vehículos — 20 herramientas" con la tabla de arriba (parámetros reales, `*` obligatorios, efectos sobre `Expense`).
- Sección Gastos: agregar `vehicleId` a `list_expenses`, `create_expense`, `update_expense` y `vehicle` a las respuestas; ajustar `delete_expense`.
- "Lo que el MCP no puede hacer": sin borrado de vehículos, ítems, trayectos, tanqueos, mantenimientos ni precios; sin alertas de próximo mantenimiento.
- "Trampas conocidas": (a) ids de sub-recursos (`vehicleId` + `itemId|tripId|refuelId|recordId`, y `id` solo en `get_vehicle`/`update_vehicle`); (b) `estimate_trip_cost` es POST pero no persiste; (c) `create_vehicle_trip` 400 sin precio; (d) tanqueos/mantenimientos ya crean su gasto: no duplicar; (e) llevar peajes+parqueadero a 0 borra el gasto de extras; (f) editar el `Expense` vinculado no actualiza el registro; (g) el rate limit de 10 req/min hace costosas las secuencias estimate → trayecto → tanqueo.
- `docs/mcps/README.md`: nota "spec-041" (20 tools nuevas, 3 modificadas, sin tools de borrado), actualizar el conteo ("91 herramientas, 64 financieras") y la fila del anexo ("Las 64 herramientas…").

### Para @tester

Casos `TC-MCP-041-NNN` a cubrir: `list_vehicles`/`get_vehicle`; `create_vehicle` (feliz, umbrales inválidos → `isError`); `update_vehicle` (archivar, `debtId: null`); `update_fuel_price` + `list_fuel_prices`; CRUD de catálogo con `wearCostPerKm = 60` (AC-3); `estimate_trip_cost` (AC-4, AC-5 incluyendo `NO_FUEL_PRICE` y `NO_DURATION`, y que no persiste); `create_vehicle_trip` (sin `Expense`, con extras = un `Expense`, sin precio → `isError`, vehículo inactivo → `isError`); `update_vehicle_trip` (snapshot vs `recalculateWithCurrentPrices`, extras a 0); `create_vehicle_refuel` (gasto + precio, odómetro inconsistente → `isError`, AC-11 con `list_vehicle_refuels`); `create_maintenance_record` (`updateCatalogPrice` con/sin `itemId`); `update_vehicle_refuel`/`update_maintenance_record` propagan al `Expense`; `get_vehicle_monthly_summary` con y sin `vehicleId` (AC-15); `create_expense`/`update_expense`/`list_expenses` con `vehicleId` (`null` desvincula, ahorro → `isError`, vehículo inexistente → `isError`); `tools/list` **no** contiene ninguna tool de borrado de vehículos (AC-19). Limpieza: no hay tools de borrado, así que los datos de prueba se eliminan vía REST (`DELETE /vehicles/:id`); `fuel_prices` no tiene DELETE, restaurar el precio anterior con `update_fuel_price`.

**Ajustes de UI aprobados durante la implementación (2026-12-10)**
- `GET /budgets/:id` marca `generatedByVehicle: true` en los gastos creados por
  un tanqueo, mantenimiento o peaje; la UI les desactiva el selector de vehículo.
- Calculadora: si el combustible no tiene precio y se escribe uno a mano, al
  guardar el trayecto la app pregunta si lo registra como vigente
  (`PUT /fuel-prices/:fuelType`) y después guarda. Sin precio escrito, no se
  puede guardar.

## Fases de implementación

### Fase 0 — Paquete de aceptación (junto con el spec, en rojo)
- [x] Este spec en `[NOT STARTED]`.
- [x] `backend/src/vehicles/trip-cost.util.spec.ts` — fórmula y casos borde.
- [x] `backend/src/vehicles/refuel-efficiency.util.spec.ts` — tramos, parciales, primer lleno, km ≤ 0.
- [x] `backend/test/e2e-041-vehiculos-trayectos-y-costos.e2e-spec.ts` — un caso por AC de backend; el cleanup borra los presupuestos auto-creados.
- [x] `docs/testing/test-041-vehiculos-trayectos-y-costos.md` — `TC-041-NNN` y `TC-MCP-041-NNN`.

### Fase 1 — Backend: esquema
- [x] `src/common/enums/fuel-type.enum.ts`.
- [x] Entidades en `src/vehicles/entities/` (6).
- [x] `Expense.vehicle` / `vehicleId` + índice.
- [x] Migración `src/migrations/<timestamp>-AddVehicles.ts`; verificar sin diff con `migration:generate`; probar `up`/`down`/`up` en local. _Verificada (up/down/up) en una rama de Neon, Postgres 18; sin diferencias de esquema atribuibles a este spec._

### Fase 2 — Backend: cálculo, vehículos, precios y catálogo
- [x] `trip-cost.util.ts` y `refuel-efficiency.util.ts` (unit tests en verde).
- [x] DTOs de vehículo, estimación, precio, catálogo y consulta de resumen; validación `Vf > Vc`.
- [x] `vehicles.service.ts`, `fuel-prices.service.ts`, `vehicle-maintenance.service.ts` (catálogo).
- [x] `vehicles.controller.ts`, `fuel-prices.controller.ts`, `vehicles.module.ts`; registrar en `app.module.ts`.

### Fase 3 — Backend: trayectos, tanqueos y mantenimientos (con `Expense`)
- [x] `vehicle-trips.service.ts`: snapshot, D7, extras → `Expense` en transacción con `findOrCreateBudgetForDate`.
- [x] `vehicle-refuels.service.ts`: tanqueo + `Expense` en transacción, odómetro monótono, actualización de precio por fecha.
- [x] Mantenimientos realizados con `Expense` y `updateCatalogPrice`.
- [x] Propagación de edición/borrado al `Expense` vinculado (D6).

### Fase 4 — Backend: `Expense.vehicleId` y resumen
- [x] DTOs de expense (`vehicleId`, `null` en PATCH, filtro).
- [x] `expenses.service.ts`: validar vehículo, 400 en aporte de ahorro, filtro, join recortado, `duplicate`.
- [x] `budgets.service.ts`: `duplicate()` conserva `vehicleId`; `findOne()` trae `vehicle`.
- [x] `vehicle-summary.service.ts` reutilizando `applyMonthScope`.

### Fase 5 — Frontend
> Leer `frontend/DESIGN.md` y las skills `react-best-practices`, `react-hook-form`, `zod`, `tailwind-css-patterns`, `accessibility`, `frontend-design` antes de escribir.
- [x] Tipos en `src/types/index.ts` (copiados de los DTO reales).
- [x] `src/services/vehicles/*` y `src/hooks/vehicles/*` (calculadora con `useQuery` + debounce).
- [x] Componentes `src/components/vehicles/*`: `VehicleCard`, `VehicleForm`, `FuelPricesPanel`, `TripForm`, `TripCostCalculator`, `RefuelForm`, `MaintenanceItemForm`, `MaintenanceRecordForm`, `VehicleMonthlySummaryCard`.
- [x] Páginas `VehiclesView` y `VehicleDetailView` (pestañas Resumen, Trayectos, Tanqueos, Mantenimiento, Configuración; navegación por mes).
- [x] Rutas `/vehicles` y `/vehicles/:id` fuera de `FinancesLayout`; Sidebar; `FinancesDashboard`.
- [x] Selector "Vehículo" en `PlannedExpenseForm`, `ExpenseForm` y edición inline de `BudgetExpensesTable`; chip de vehículo.
- [x] Invalidaciones de React Query (tanqueo/mantenimiento/extras → `budgets`, `expenses`; `useExpenses` → `vehicles`).
- [x] Entrada del chip en `frontend/DESIGN.md`.

### Fase 6 — MCP: actualizar `todo-api`
> Requiere las Fases 2-4 terminadas (servicios exportados y DTO definitivos). Se ejecuta antes de la Fase 8 para que `@tester` valide las tools. Sin tools de borrado.
- [x] `vehicles.module.ts`: exportar `VehiclesService`, `FuelPricesService`, `VehicleMaintenanceService`, `VehicleTripsService`, `VehicleRefuelsService`, el servicio de mantenimientos realizados y `VehicleSummaryService`; `mcp.module.ts`: importar `VehiclesModule`.
- [x] `mcp.service.ts`: inyectar los servicios en el constructor y agregar `registerVehicleTools(server)` (llamado desde `createServer()`) con las 20 tools de la tabla de Evaluación MCP: schemas Zod idénticos a los DTO, `.strict()` + `registerTool` en las de escritura, `.refine` en `create_vehicle` (umbrales) y `create_maintenance_record` (`updateCatalogPrice` ⇒ `itemId`), handlers con `try/catch` → `ok()`/`err()` (`isError: true`).
- [x] Extender `create_expense` (`vehicleId?`), `update_expense` (`vehicleId?` nullable) y `list_expenses` (`vehicleId?`) y ajustar las descripciones de `get_expense`, `get_budget`, `duplicate_expense`, `duplicate_budget` y `delete_expense`.
- [x] Confirmar que no se registra ninguna tool `delete_*` de vehículos, ítems, trayectos, tanqueos, mantenimientos ni precios (`tools/list` lo comprueba).
- [x] `docs/mcps/README.md`: nota spec-041 (20 tools nuevas, 3 modificadas, sin borrados), conteos (91 tools, 64 financieras) y fila del anexo.
- [x] `docs/mcps/finanzas-personales.system-prompt.md`: aplicar los cambios descritos en "Qué debe decir el system prompt" (rol, modelo de datos, tabla de tools, reglas de negocio, flujos, límites). `asistente-personal.system-prompt.md` no se toca.
- [x] `docs/mcps/finanzas-personales.capacidades.md`: aplicar los cambios descritos en "Qué debe decir el anexo" (conteos, sección Vehículos, gastos, límites, trampas).
- [x] Verificar con `tools/list` y llamadas reales (`curl` a `/mcp` con `MCP_API_KEY`, en local) que cada una de las 20 tools y las 3 extendidas responde según contrato, incluidos los casos de error con `isError: true`; limpiar los datos de prueba vía REST (`DELETE /vehicles/:id`) y restaurar el precio de combustible previo. _Verificado el 2026-12-10 contra la rama de Neon: 91 tools, 31 llamadas correctas (incluidos los errores con `isError`)._
- [x] Dejar el resultado de la verificación y los `TC-MCP-041-NNN` pendientes para `@tester`.

### Fase 7 — Documentación técnica
- [x] `backend/CLAUDE.md`, `frontend/CLAUDE.md`, `CLAUDE.md` raíz (rutas y entidades), `spec/backlog.md`.

### Fase 8 — Pruebas y revisión
- [x] Unit (207) y e2e del spec-041 en verde, contra la rama de Neon `test-spec-041`.
- [x] @reviewer: aprobado sin bloqueantes (2026-12-10).
- [x] Ronda manual de `test-041`: 35/35, ejecutada por Claude y confirmada por el usuario (2026-12-10).

## Criterios de aceptación

- **AC-1** Se crea, edita, archiva y borra un vehículo con combustible, dos rendimientos y umbrales (default 15/60). `freeFlowSpeedKmh ≤ congestionSpeedKmh` o un rendimiento ≤ 0 → 400.
- **AC-2** `PUT /fuel-prices/corriente` crea/actualiza el precio y lo usan todos los vehículos de corriente.
- **AC-3** CRUD del catálogo. Con aceite 200.000 / 10.000 km y llantas 1.600.000 / 40.000 km → `wearCostPerKm = 60`.
- **AC-4** `trip-estimate` con Ec 30, Eh 50, Vc 15, Vf 60, P 16.000, 30 km, 60 min (v = 30): t = 1/3, E = 36,667, galones = 0,818, combustible = 13.090,91, desgaste = 1.800, estimado = 14.890,91. No persiste nada.
- **AC-5** `trip-estimate`: min 0/ausente → Ec + `NO_DURATION`; v ≤ Vc → Ec; v ≥ Vf → Eh; catálogo vacío → desgaste 0 + `EMPTY_MAINTENANCE_CATALOG`; sin precio → costos null + `NO_FUEL_PRICE`; km ≤ 0 → 400.
- **AC-6** Crear un trayecto guarda snapshot y costos estimados y **no** crea `Expense` si no hay peajes/parqueadero. Sin precio de combustible → 400; vehículo inactivo → 400.
- **AC-7** Cambiar luego el precio de combustible o del catálogo no altera `estimatedCost` de trayectos guardados. PATCH de km recalcula con el snapshot, salvo `recalculateWithCurrentPrices: true`.
- **AC-8** Trayecto con peajes + parqueadero > 0 crea **un** `Expense` ejecutado (suma, `vehicleId`, presupuesto del mes, auto-creado si falta). Llevarlos a 0 lo borra; borrar el trayecto también.
- **AC-9** Un tanqueo crea un `Expense` ejecutado por `totalAmount` en el presupuesto de su mes, con `vehicleId`, y actualiza `fuel_prices` de su tipo solo si su fecha ≥ `effectiveDate` vigente.
- **AC-10** Odómetro de tanqueo inconsistente con los de otras fechas → 400.
- **AC-11** Llenos L1 (10.000 km), parcial P (10.200 km, 3 gal), lleno L2 (10.500 km, 7 gal) → L2 `realKmPerGallon = 50`; L1 y P null.
- **AC-12** Un mantenimiento realizado crea un `Expense` ejecutado; con `updateCatalogPrice: true` e `itemId`, el precio del ítem pasa a `amount`.
- **AC-13** Editar monto/fecha de tanqueo o mantenimiento actualiza su `Expense` sin cambiarlo de presupuesto. Borrar el `Expense` (o su presupuesto) deja el registro con `expenseId = null` sin error.
- **AC-14** `POST`/`PATCH /finances/expenses` aceptan `vehicleId` (`null` desvincula); `GET ?vehicleId=` filtra; vehículo inexistente → error; en aporte de ahorro → 400; duplicar gasto o presupuesto conserva `vehicleId`.
- **AC-15** El resumen mensual reporta km, nº de trayectos, estimado (combustible, desgaste) y real separado (tanqueos, mantenimiento, extras, fijos, cuotas de la deuda vinculada) **sin doble conteo**.
- **AC-16** Borrar un vehículo elimina trayectos, tanqueos, catálogo y registros; sus `Expense` quedan en el presupuesto con `vehicleId = null`.
- **AC-17** La UI en `/vehicles` (también en móvil) muestra lista, precios y resumen; el detalle tiene calculadora en vivo con "Guardar como trayecto", trayectos por mes, tanqueos con rendimiento real y catálogo editable.
- **AC-18** "Vehículos" aparece en Sidebar y `FinancesDashboard`; el presupuesto muestra el chip de vehículo y permite asignarlo al crear y en edición inline.
- **AC-19 (MCP)** El agente invoca `create_vehicle`, `update_vehicle`, `estimate_trip_cost`, `create_vehicle_trip`, `create_vehicle_refuel`, `create_maintenance_record`, `update_fuel_price`, `get_vehicle_monthly_summary` y `create_expense` con `vehicleId`, con los resultados de AC-1 a AC-15; no existen tools de borrado de vehículos; los errores llegan con `isError: true`.

## Riesgos

- **Enum compartido:** declarar `enumName: 'fuel_type_enum'` en las 3 entidades y verificar el diff con `migration:generate`.
- **Doble conteo en el resumen:** "fijos" debe excluir los `Expense` vinculados a registros (AC-15).
- **Divergencia gasto/registro (D6):** editar el `Expense` en el presupuesto no actualiza el registro. Documentado, no bloqueado.
- **Estimado vs real:** el desgaste estimado es continuo; el mantenimiento real llega en pagos grandes y esporádicos. La UI debe explicar la diferencia mensual.
- **Producción:** Postgres 18 (Neon) vs 16 local. Migración solo aditiva; ensayar en rama de Neon.

## Pruebas asociadas
- **Manuales:** `docs/testing/test-041-vehiculos-trayectos-y-costos.md` — `TC-041-NNN` y `TC-MCP-041-NNN`.
- **Automáticas (backend):**
  - `backend/test/e2e-041-vehiculos-trayectos-y-costos.e2e-spec.ts`
  - `backend/src/vehicles/trip-cost.util.spec.ts`
  - `backend/src/vehicles/refuel-efficiency.util.spec.ts`

## Aprobación de implementación
> Claude no escribe código de implementación hasta que esta sección esté marcada.
- [x] Paquete (spec + pruebas) aprobado por el usuario
- **Fecha de aprobación:** 2026-12-10 ("Implementa el spec 041")
