# spec-040 — [TESTING] Presupuesto unificado: gastos e ingresos del mes en el presupuesto, y eliminación de CDTs

> Estado inicial obligatorio: `[NOT STARTED]`.
> Actualizar a `[IN PROGRESS]`, `[TESTING]` o `[DONE]` según avance.

## Contexto

spec-035 fusionó `BudgetItem` en `Expense`: un gasto es una sola fila con plan
(`plannedAmount`) y ejecución (`amount` + `date`). Un gasto **no planeado** es,
por tanto, un ítem del presupuesto con pago realizado y sin `plannedAmount`.

El modelo ya lo soporta, pero la experiencia sigue partida en tres lugares:

- **`/finances/expenses`** lista los gastos por mes, aparte del presupuesto.
  Allí se registra el gasto ya pagado; el detalle de presupuesto solo ofrece
  "agregar gasto planeado" (`PlannedExpenseForm`).
- **`/finances/incomes`** lista los ingresos; el presupuesto solo muestra su
  suma (`totalIncome`), sin la lista ni forma de editarlos.
- **Gastos sin presupuesto:** el auto-vínculo de spec-035 (decisión 4) solo
  vincula si el presupuesto del mes **ya existe**. Si no, el gasto queda con
  `budgetId = null` y solo se ve en `ExpensesView`. Al quitar esa vista, esos
  gastos serían invisibles.

Además, el usuario no usa los CDTs: hay que eliminar el menú y todo el dominio.

**Objetivo:** el presupuesto del mes es **el** lugar de las finanzas del mes:
allí se listan, crean, editan, duplican y borran sus gastos (planeados y no
planeados) e ingresos. Todo gasto o ingreso con fecha pertenece a un
presupuesto, que se crea solo si hace falta.

## Decisiones tomadas con el usuario (2026-12-10)

1. **Menús absorbidos:** Gastos e Ingresos desaparecen de Sidebar, rutas y
   `FinancesDashboard`; su CRUD pasa al detalle de presupuesto. Ahorros,
   Deudas, Lista de deseos, Cuentas y Tarjetas no cambian.
2. **Auto-creación de presupuesto:** al crear o mover a una fecha un gasto o un
   ingreso en un mes sin presupuesto, el backend crea el presupuesto vacío
   `"Presupuesto <Mes> <Año>"` (`autoBudgetName()`) y vincula el gasto. Una
   migración aplica la regla a los registros existentes.
3. **Ingresos por fecha:** `Income` **no** gana `budgetId`. El presupuesto
   muestra los ingresos cuya `date` cae en su mes. Crear/mover un ingreso a un
   mes sin presupuesto también crea el presupuesto (para que se vea).
4. **CDTs: eliminación total** — entidad, endpoints, tabla (`DROP`), las 6
   tools MCP y todo el frontend. El usuario aceptó explícitamente perder esos
   datos. Las tools solo las consume el agente `finanzas-personales`.
5. **Gasto sin `date` ni `budgetId`:** desde ahora se rechaza con **400**,
   incluidos los gastos solo planeados sin presupuesto (regla nueva de
   servicio; el DTO actual los admite). Los
   que ya existen se vinculan al presupuesto del mes de su `createdAt`
   (creándolo si falta).
6. **Duplicar presupuesto sobre un mes existente:** `POST /budgets/:id/duplicate`
   ya **no** responde 409 si el mes destino tiene presupuesto: copia los gastos
   planeados **dentro** del existente, conservando su nombre y sus gastos.
7. **Pruebas existentes:** se autoriza ajustar las aserciones que codifican
   "nunca se crea presupuesto automáticamente" (`e2e-035` AC-3 y AC-7, mocks de
   `expenses.service.spec.ts` y `expenses.service.duplicate.spec.ts`, y lo que
   salga de la auditoría de la Fase 0). Solo esas aserciones; cada cambio se
   lista en "Cambios durante la implementación".
8. **Edición inline completa:** la edición inline del detalle permite vaciar
   `plannedAmount`, `amount` y `date` (deuda de spec-038), siempre que el gasto
   conserve plan o ejecución.
9. **Ingresos al duplicar** (decidida tras la implementación): se copian solo
   si el duplicado crea el presupuesto destino.
10. **Sin 500 por mes ocupado** (ídem): `PATCH /budgets/:id` hacia un mes con
    presupuesto responde 409, y `duplicate` crea el destino con `ON CONFLICT`.

### Decisiones técnicas propuestas (incluidas en la aprobación del paquete)

- **T1 — Gasto registrado desde el presupuesto:** el frontend envía `budgetId`
  explícito (manda sobre la fecha, spec-035 decisión 3) y avisa si la fecha
  cae fuera del mes del presupuesto.
- **T2 — `PATCH budgetId: null` en un gasto con `date`:** **400** (dejaría el
  gasto fuera de todo presupuesto). Sin `date` también es 400 (regla 5).
- **T3 — `update` de un gasto que ya tiene presupuesto:** cambiar su `date` no
  lo mueve de presupuesto (se conserva spec-035 decisión 3). Solo se auto-vincula
  (creando si hace falta) cuando el gasto no tenía presupuesto.
- **T4 — `POST /budgets` sobre un mes existente:** **409**
  `Budget already exists for month M/YYYY` (hoy termina en 500 por
  `UQ_budgets_month_year`). No se vuelve idempotente.
- **T5 — Concurrencia:** `findOrCreateBudget` usa `INSERT … ON CONFLICT
  (month, year) DO NOTHING` y luego lee; nunca atrapa el `23505` (abortaría
  las transacciones de deudas y metas). Las fechas se separan por partes
  (`'YYYY-MM-DD'`), nunca con `new Date()`.
- **T6 — Redirecciones:** `/finances/expenses` y `/finances/incomes` llevan al
  presupuesto del mes en curso (o a `/finances/budgets` si no existe);
  `/finances/cdts` lleva a `/finances`.
- **T7 — Subcomponentes:** `BudgetDetailView.tsx` (766 líneas) se divide en
  `pages/finances/budget-detail/BudgetExpensesTable.tsx` y
  `BudgetIncomesSection.tsx` (usan hooks, por eso no van en `components/`).
  La página queda como orquestador.

## Alcance

### Incluye

- Auto-creación de presupuesto en todos los caminos que crean o fechan gastos:
  `expenses.create/update/duplicate`, `debts.payOff`, `savingsGoals.purchase`;
  y en `incomes.create/update`.
- 400 para gasto sin `date` ni `budgetId` (create) y para dejar un gasto sin
  presupuesto (update).
- 409 explícito en `POST /budgets` para mes existente.
- `POST /budgets/:id/duplicate` copia dentro del presupuesto destino si existe.
- `GET /budgets/:id` devuelve también `incomes: Income[]` del mes.
- Migración de datos que vincula gastos huérfanos y crea presupuestos para los
  meses con ingresos.
- Eliminación total de CDTs (backend, migración `DROP`, MCP, frontend, docs).
- Detalle de presupuesto: "Registrar gasto" (no planeado), sección de ingresos
  (CRUD), búsqueda por descripción, filtro Todos/Planeados/Ejecutados, chip y
  selector de tarjeta, acción "Duplicar" por fila, edición inline que permite
  vaciar campos.
- Retiro de `ExpensesView`, `IncomesView`, `CdtsView`, `ExpenseCard` y de los
  menús; redirecciones de las rutas viejas.
- Fase MCP y documentación.

### No incluye

- `budgetId` en `Income` (decisión 3).
- Cambios en Ahorros, Deudas, Lista de deseos, Cuentas o Tarjetas más allá de
  usar el nuevo helper de auto-creación.
- Mover un gasto entre presupuestos al cambiar su fecha (T3).
- Gráficas o comparativas entre meses.
- Idempotencia de `POST /budgets` (T4).
- Optimizar `BudgetsService.findAll()` (deuda de spec-035, sigue en backlog).

## Impacto en el sistema

### Backend (`backend/src/`)

| Archivo | Cambio |
|---|---|
| `finances/budget-calendar.util.ts` | `findOrCreateBudget` con `ON CONFLICT DO NOTHING` + lectura; nuevo `findOrCreateBudgetForDate(manager, 'YYYY-MM-DD')` |
| `finances/expenses.service.ts` | `create`/`update`/`duplicate` usan el helper dentro de una transacción; 400 sin `date` ni `budgetId`; 400 al dejar `budgetId: null` |
| `finances/incomes.service.ts` | `create`/`update` (si cambia `date`) usan el helper en transacción; `Income` no cambia de shape |
| `finances/debts.service.ts` | `payOff()` usa el helper en lugar de `manager.findOne(Budget)` |
| `finances/savings-goals.service.ts` | `purchase()` usa el helper para el retiro |
| `finances/budgets.service.ts` | `create()` 409 previo; `findOne()` + `incomes[]`; `duplicate()` copia dentro del destino existente |
| `finances/{expenses,incomes,budgets}.controller.ts` | Swagger actualizado |
| `finances/cdts.controller.ts`, `cdts.service.ts`, `entities/cdt.entity.ts`, `dto/{create,update}-cdt.dto.ts` | **Eliminados** |
| `finances/finances.module.ts` | Sin registros de CDT (forFeature, providers, controllers, exports) |
| `mcp/mcp.service.ts` | − `registerCdtTools` y `CdtsService`; descripciones actualizadas (ver Evaluación MCP) |
| `migrations/1787100000005-LinkExpensesAndIncomesToBudgets.ts` | **Nueva** — datos |
| `migrations/1787100000006-DropCdts.ts` | **Nueva** — esquema |

### Frontend (`frontend/src/`)

| Archivo | Cambio |
|---|---|
| `App.tsx` | − rutas `expenses`, `incomes`, `cdts`; + redirecciones (T6) |
| `components/layout/Sidebar.tsx` | − 3 `NavLink` (e iconos sin uso) |
| `pages/finances/FinancesDashboard.tsx` | − tarjetas Gastos, Ingresos, CDTs |
| `hooks/usePageTitle.ts` | − 3 entradas |
| `pages/finances/BudgetDetailView.tsx` | Orquestador; botón "Registrar gasto"; usa los subcomponentes |
| `pages/finances/budget-detail/BudgetExpensesTable.tsx` | **Nuevo** — tabla actual + búsqueda, filtro de estado, tarjeta, duplicar, vaciado de campos |
| `pages/finances/budget-detail/BudgetIncomesSection.tsx` | **Nuevo** — ingresos del mes con CRUD |
| `pages/finances/budget-detail/CurrentBudgetRedirect.tsx` | **Nuevo** — redirección T6 |
| `components/finances/ExpenseForm.tsx` | + prop opcional `budgetId`; `executed` por defecto al registrar desde el presupuesto |
| `pages/finances/BudgetsView.tsx` | El `ConfirmDialog` de borrado avisa que los ingresos del mes no se borran |
| `hooks/finances/useIncomes.ts` | Mutations invalidan también `['budgets']`; se elimina la lista si queda sin consumidores |
| `types/index.ts` | − `Cdt` y DTOs; + `incomes: Income[]` en el detalle de presupuesto |
| `pages/finances/{ExpensesView,IncomesView,CdtsView}.tsx`, `components/finances/{ExpenseCard,CdtCard,CdtForm}.tsx`, `hooks/finances/useCdts.ts`, `services/finances/cdts.service.ts` | **Eliminados** |

### Base de datos

- `1787100000005-LinkExpensesAndIncomesToBudgets` (datos):
  1. Crea presupuestos `"Presupuesto <Mes> <Año>"` (`ON CONFLICT DO NOTHING`)
     para: meses de gastos con `budgetId IS NULL AND date IS NOT NULL`; meses
     de `createdAt` de gastos con `budgetId IS NULL AND date IS NULL`; meses de
     ingresos sin presupuesto.
  2. Vincula esos gastos (por `date`, o por `createdAt` si no tienen fecha).
  3. Registra conteos antes/después. `down()` vacío y justificado (el estado
     vinculado es válido en el esquema anterior).
- `1787100000006-DropCdts` (esquema): `DROP TABLE "cdts"`. `down()` recrea la
  tabla **vacía** con el DDL de `1782200000001` (reversión con pérdida).

## Evaluación MCP

**¿Aplica MCP?** Sí.

- **MCP existente a modificar:** `todo-api`. No se crea MCP ni tools nuevas.
- **Tools eliminadas (6):** `list_cdts`, `get_cdt`, `get_active_cdts`,
  `create_cdt`, `update_cdt`, `delete_cdt`. Conteos: 50 → 44 financieras,
  77 → 71 totales. Único consumidor: `finanzas-personales`.
  `asistente-personal` no las menciona.
- **Tools con cambio de comportamiento/descripción:**

| Tool | Cambio |
|---|---|
| `create_expense` | Sin `budgetId` y con `date`: vincula al presupuesto del mes y **lo crea vacío si no existe**. Sin `date` ni `budgetId`: error (`.refine()` en el schema Zod) |
| `update_expense` | Auto-vincula (creando) solo si el gasto no tenía presupuesto (T3); `budgetId: null` es error (T2) |
| `duplicate_expense` | Crea el presupuesto destino si falta |
| `create_income` / `update_income` | Crean el presupuesto del mes de `date` si falta; el ingreso no gana `budgetId` |
| `pay_debt_full` / `purchase_savings_goal` | Crean el presupuesto del mes si falta |
| `create_budget` | 409 si el mes ya tiene presupuesto (posiblemente auto-creado): usar `list_budgets` primero |
| `duplicate_budget` | Si el destino existe, copia dentro de él (decisión 6) |
| `get_budget` | + `incomes` (aditivo) |
| `list_budgets` / `get_monthly_expense_summary` | Descripción: pueden aparecer presupuestos auto-creados; `budgetId: null` solo en meses sin movimientos |

- **No se expone nada nuevo** (p. ej. un flag `budgetCreated`): el gasto
  devuelto ya trae `budget`, y el MCP proyecta sobre los servicios sin
  lógica propia (criterio spec-039).
- **System prompts afectados:**
  - `docs/mcps/finanzas-personales.system-prompt.md`: quitar CDTs (L3, L9,
    L13, sección "CDTs" L120-136, tabla de tools L272-280, ejemplo L546-547);
    en L339 quitar solo la palabra "CDTs" (invertir sigue siendo `ahorro` +
    `aporte`); corregir L36 ("nunca se crea un presupuesto nuevo desde aquí"),
    L457-474 y L538 (flujo con auto-creación); nueva regla "no llames
    `create_budget` solo para registrar un gasto o ingreso; ante un 409 usa el
    existente".
  - `docs/mcps/finanzas-personales.capacidades.md`: L81, L105, L114; quitar
    "CDTs — 6 herramientas"; "50 herramientas" → 44; trampa del 409.
  - `docs/mcps/README.md`: quitar CDTs, conteos 44/71, nota spec-040.
  - `asistente-personal.system-prompt.md`: sin cambios.
- **Fase de MCP en este spec:** Fase 6.

## Fases de implementación

### Fase 0 — Paquete de aceptación (entregado con este spec)
- [x] `docs/testing/test-040-presupuesto-unificado.md` (TC-040-NNN y TC-MCP-040-NNN)
- [x] `backend/test/e2e-040-presupuesto-unificado.e2e-spec.ts` en rojo
- [x] `backend/src/finances/budget-calendar.util.spec.ts` en rojo
- [x] Auditoría de pruebas existentes afectadas por la nueva regla (listada en "Pruebas asociadas")

### Fase 1 — Backend: auto-creación de presupuesto
- [x] `budget-calendar.util.ts`: `findOrCreateBudget` con `ON CONFLICT DO NOTHING` + `findOrCreateBudgetForDate` (T5)
- [x] `expenses.service.ts`: `create` (helper / 400 sin `date` ni `budgetId`), `update` (T2, T3), `duplicate` (helper con `destDate` o `(year, month)`); todo en transacción
- [x] `incomes.service.ts`: `create` y `update` con helper en transacción
- [x] `debts.service.ts → payOff()` y `savings-goals.service.ts → purchase()` con helper
- [x] Ajustar las pruebas autorizadas (decisión 7) y registrar cada cambio

### Fase 2 — Backend: presupuestos
- [x] `budgets.service.ts → create()`: 409 previo (T4)
- [x] `findOne()`: `incomes[]` del mes, ordenados por `date` y `createdAt`
- [x] `duplicate()`: copia dentro del destino existente (decisión 6), conservando nombre y gastos
- [x] Swagger de `expenses`, `incomes` y `budgets`

### Fase 3 — Migración de datos
- [x] `1787100000005-LinkExpensesAndIncomesToBudgets` con conteos antes/después y `down()` justificado
- [x] Verificación (en rama de Neon, no había Postgres local): 0 gastos sin `budgetId`; todo mes con ingresos tiene presupuesto; totales de gastos e ingresos sin cambio

### Fase 4 — Eliminación de CDTs (backend)
- [x] `1787100000006-DropCdts` (`down()` recrea la tabla vacía)
- [x] Borrar entidad, servicio, controlador y DTOs; limpiar `finances.module.ts`

### Fase 5 — Frontend
- [x] Releer `frontend/DESIGN.md` (chips de tipo y de movimiento) antes de escribir UI
- [x] `types/index.ts`, `useIncomes` (invalidar `['budgets']`), borrar `useCdts` y `cdts.service`
- [x] `budget-detail/BudgetExpensesTable.tsx`: tabla actual + búsqueda, filtro de estado, tarjeta (chip + selector), "Duplicar" (`DuplicateExpenseForm`), vaciado de campos (decisión 8); respetar T3 de spec-039 (aporte materializado)
- [x] `budget-detail/BudgetIncomesSection.tsx`: lista y CRUD con `IncomeForm` + `ConfirmDialog`; aviso si la fecha cae en otro mes
- [x] "Registrar gasto" con `ExpenseForm` (`budgetId` explícito, `executed` por defecto, fecha precargada: hoy si es el mes en curso, si no el día 1; aviso T1)
- [x] `BudgetsView`: texto del `ConfirmDialog` de borrado
- [x] `App.tsx` (redirecciones T6), `Sidebar`, `FinancesDashboard`, `usePageTitle`
- [x] Borrar `ExpensesView`, `IncomesView`, `CdtsView`, `ExpenseCard`, `CdtCard`, `CdtForm`
- [x] `npm run build` y `npm run lint` sin referencias colgantes (quedan 3 errores de lint previos en `Login.tsx` y `auth.service.ts`)

### Fase 6 — MCP: actualizar `todo-api`
> Delegar a `@mcp-builder`. Antes de la fase de pruebas e2e.
- [x] Eliminar `registerCdtTools`, la inyección de `CdtsService` y su import
- [x] Actualizar descripciones de las tools de la tabla de "Evaluación MCP"; `.refine()` en `create_expense`
- [x] Actualizar `docs/mcps/README.md`
- [x] Actualizar `docs/mcps/finanzas-personales.system-prompt.md` y `finanzas-personales.capacidades.md`
- [x] Verificar por JSON-RPC (`tools/list` sin `*_cdt*` + casos TC-MCP-040), respetando el rate limit de 10 req/min

### Fase 7 — Documentación técnica
- [x] `CLAUDE.md` raíz: contexto, rutas y entidades sin CDTs
- [x] `backend/CLAUDE.md`: rutas, entidad `Cdt`, migraciones, "auto-vínculo" → auto-creación, `payOff`, tabla de tools
- [x] `frontend/CLAUDE.md`: rutas, componentes, descripción de `BudgetDetailView`
- [x] `spec/backlog.md`: cerrar como obsoletos los ítems de `ExpenseCard` "Sin presupuesto", `paymentDate` en `ExpensesView`, lint de `ExpensesView.tsx:151` y la edición inline de spec-038

### Fase 8 — Pruebas y revisión
- [x] `@reviewer`
- [x] Ronda manual `test-040` (la ejecuta el usuario)
- [ ] `@tester`: `npm run test` y `npm run test:e2e` en verde (incluidos e2e-023, 026, 035, 038, 039) y build de backend y frontend

### Nota de despliegue
Antes del push a `main`: crear en Neon la rama `backup-pre-vX.Y.Z` y dejarla
intacta (el `DROP TABLE cdts` es definitivo y el PITR solo cubre 6 h); ensayar
ambas migraciones en una rama desechable y comparar conteos (CLAUDE.md →
Despliegue, paso 2).

## Cambios durante la implementación

> Registrar aquí cada aserción de pruebas existentes ajustada (decisión 7) y
> cualquier desviación aprobada.

- **Ensayo de migraciones (2026-12-10)** en una rama desechable de Neon copia de producción (ya
  eliminada): pendientes 003–006 aplicadas sin errores; 12 presupuestos, 411 gastos, 0 huérfanos y
  totales sin cambio; 0 filas en `cdts`. Con filas ficticias, la 005 vinculó un gasto con fecha y
  otro sin fecha y creó el presupuesto del mes de un ingreso. Producción aún no tiene las
  migraciones de spec-039.
- **e2e y MCP (2026-12-10)** en una rama desechable de Neon (ya eliminada), con las pruebas copiadas
  sin las líneas `DB_*`: e2e-023, 026, 035, 037, 038, 039 y 040 en verde (206 pruebas, 3 `todo`). En
  la suite completa solo fallan además `app.e2e-spec` y `auth.e2e-spec` TC-014 (previos, en backlog).
  Los 12 casos TC-MCP-040 pasan por JSON-RPC (meses de 2037); la ronda manual sigue pendiente.
- **Ronda manual (2026-12-10):** 16/16 en Chrome. Hallazgos corregidos: la edición inline explica
  por qué no se puede guardar, y Guardar/Cancelar van en una línea bajo la fila (la columna fija de
  spec-038 tapaba "Real" en ventanas angostas).
- `e2e-040`: lee el vínculo como `budget.id` (la API no devuelve `budgetId`, tampoco la MCP) y usa
  meses de 2032 que no choquen con las cuotas de la meta de AC-9.
- `e2e-035` AC-7: un origen pasa del mes 6 al 11 (junio ya lo auto-crea el caso anterior).
- `e2e-039`: la limpieza borra los presupuestos auto-creados (rompían el AC-3 de `e2e-038`).
- `e2e-035` AC-2 ("solo planeado"): ahora crea un presupuesto y envía `budgetId` (regla 5).
- `e2e-035` AC-3: el caso "deja budgetId null" pasa a "crea el presupuesto del mes".
- `e2e-035` AC-7: los orígenes plan-only llevan `budgetId`; el destino sin presupuesto ahora lo crea.
- `e2e-039` AC-6 y AC-8: los aportes y retiros solo planeados llevan `budgetId`.
- `expenses.service.duplicate.spec.ts`: el mock del repositorio expone `manager.transaction`.
  `expenses.service.spec.ts` no necesitó cambios.
- Hallazgo de `@reviewer`: duplicar un presupuesto sobre su propio mes responde 400 (antes lo
  impedía el 409); caso añadido al e2e-040.
- `ExpenseForm` recibe, además de `budgetId`, la prop `period` (mes del presupuesto) para la fecha
  por defecto y el aviso T1.
- `BudgetsView` muestra el 409 al crear un presupuesto de un mes ocupado (antes el error no se capturaba).

## Criterios de aceptación

1. **AC-1** El Sidebar y `FinancesDashboard` no muestran Gastos, Ingresos ni CDTs. `/finances/expenses` y `/finances/incomes` llevan al presupuesto del mes en curso (o a `/finances/budgets`); `/finances/cdts` a `/finances`.
2. **AC-2** Desde el detalle de presupuesto se registra un gasto con `amount` + `date` y sin `plannedAmount`; aparece como no planeado y suma a `executedTotal` y `unplannedTotal`.
3. **AC-3** `POST /expenses` con `date` de un mes sin presupuesto crea `"Presupuesto <Mes> <Año>"` y vincula el gasto.
4. **AC-4** Si el mes ya tiene presupuesto, el gasto se vincula a él y no se crea otro.
5. **AC-5** Dos creaciones simultáneas en un mes sin presupuesto producen exactamente un presupuesto y ningún 500.
6. **AC-6** (gasto heredado sin presupuesto: tras las reglas 2 y 5 solo existe como dato previo a la migración; el e2e lo monta por SQL directo) `PATCH` que asigna `date` a un gasto sin presupuesto lo vincula (creando si hace falta); si ya tenía presupuesto, cambiar la fecha no lo mueve. `PATCH budgetId: null` → 400.
7. **AC-7** `POST /expenses` sin `date` ni `budgetId` → 400.
8. **AC-8** `POST /expenses/:id/duplicate` a un mes sin presupuesto lo crea y vincula la copia (origen con fecha o solo plan).
9. **AC-9** (`payOff` fecha el gasto con el día de hoy: el e2e solo puede verificar la auto-creación si el mes en curso no tiene presupuesto; si lo tiene, verifica el vínculo) `pay-off` de una deuda y `purchase` de una meta en un mes sin presupuesto crean el presupuesto y vinculan el gasto.
10. **AC-10** `POST`/`PATCH /incomes` con fecha de un mes sin presupuesto lo crean; el ingreso no gana `budgetId`.
11. **AC-11** `GET /budgets/:id` devuelve `incomes` del mes y `totalIncome` coincide con su suma.
12. **AC-12** Crear, editar o borrar un ingreso desde el detalle actualiza la lista, `totalIncome` y los porcentajes sin recargar.
13. **AC-13** `POST /budgets` para un mes con presupuesto → 409 `Budget already exists for month M/YYYY`.
14. **AC-14** `POST /budgets/:id/duplicate` hacia un mes con presupuesto copia los planeados dentro de él, conservando su nombre y sus gastos.
15. **AC-15** Tras la migración, ningún gasto queda sin `budgetId`, todo mes con ingresos tiene presupuesto y los totales de gastos e ingresos no cambian.
16. **AC-16** La tabla `cdts` no existe, `/cdts` responde 404 y no queda código `Cdt`.
17. **AC-17** El detalle permite buscar por descripción, filtrar planeado/ejecutado, ver y editar la tarjeta, duplicar un gasto a otro mes, y vaciar planeado/ejecutado/fecha conservando plan o ejecución.
18. **AC-18** (MCP) `tools/list` no expone tools de CDT; `create_expense` y `create_income` en un mes sin presupuesto lo crean; `get_budget` devuelve `incomes`; `create_budget` duplicado devuelve error de tool.

## Pruebas asociadas

- **Manuales:** `docs/testing/test-040-presupuesto-unificado.md` — casos `TC-040-NNN` y `TC-MCP-040-NNN`.
- **Automáticas (backend):** `backend/test/e2e-040-presupuesto-unificado.e2e-spec.ts` (un bloque por AC de backend) y `backend/src/finances/budget-calendar.util.spec.ts`, en rojo.
- **Pruebas existentes a ajustar (decisión 7):** `e2e-035` AC-3 (caso "deja budgetId null… y no crea uno") y AC-7 (duplicar plan-only a mes sin presupuesto; además crea un origen sin `budgetId` ni `date`); `expenses.service.spec.ts` (mocks `findOneBy → null`, ~L142-196); `expenses.service.duplicate.spec.ts` (~L47-54); más lo que salga de la auditoría de e2e-023, 026, 037, 038 y 039.

## Riesgos

- **Residuo de presupuestos en e2e:** las pruebas que crean gastos o ingresos dejan presupuestos auto-creados; la limpieza debe borrarlos.
- **Ingresos huérfanos de vista:** al borrar un presupuesto sus ingresos sobreviven pero no se ven hasta recrear el mes; se mitiga con el texto del `ConfirmDialog`.
- **Migración destructiva:** `DROP TABLE cdts` es irreversible en producción; la rama de respaldo en Neon es obligatoria.
- **e2e-040 aún no ejecutado:** no había Postgres local al redactarlo; antes de aprobar conviene correrlo para confirmar el rojo por comportamiento. Compila con el mismo error TS2322 (`authCookies`) que ya tienen los 18 e2e anteriores.
- **e2e con datos reales:** los casos AC-9 de spec-035 paginan de 20 en 20 y fallan contra datos de producción (backlog).

## Aprobación de implementación
> Claude no escribe código de implementación hasta que esta sección esté marcada.
- [x] Paquete (spec + pruebas) aprobado por el usuario
- **Fecha de aprobación:** 2026-12-10
