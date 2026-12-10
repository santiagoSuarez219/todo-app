# spec-038 — [DONE] Navegación entre presupuestos y orden de gastos por fecha de pago
> Estado inicial obligatorio: `[NOT STARTED]`.
> Actualizar a `[IN PROGRESS]`, `[TESTING]` o `[DONE]` según avance.

**Rama:** `feature/budget-navigation-and-expense-order`
**Fecha de redacción:** 2026-12-09

## Contexto

En el detalle de un presupuesto (`/finances/budgets/:id`) hoy hay dos
fricciones:

1. **No se puede pasar de un presupuesto a otro.** Para comparar o revisar el
   mes anterior/siguiente hay que volver a la lista (`/finances/budgets`) y
   entrar de nuevo.
2. **Los gastos no tienen un orden útil.** `BudgetsService.findOne()` los
   devuelve en el orden que entrega el `leftJoin` (sin `ORDER BY`), así que la
   tabla no refleja el calendario de pagos del mes. Además, un gasto planeado
   no tiene ninguna fecha: `date` es la fecha real de ejecución y solo existe
   junto con `amount` (`CHK_expenses_amount_date_together`), por lo que no hay
   forma de decir "el arriendo se paga el 5".

## Decisiones tomadas con el usuario (2026-12-09)

| # | Decisión |
|---|----------|
| D1 | **Campo nuevo `Expense.paymentDate`** (`date`, nullable): fecha en la que se *planea* pagar el gasto. Es independiente de `date` (fecha real de ejecución) y no participa en los CHECK existentes. Sin restricción de que caiga dentro del mes del presupuesto. |
| D2 | **Navegación al presupuesto existente más cercano** en orden cronológico `(year, month)`, saltándose meses sin presupuesto. Botón deshabilitado en los extremos (no hay anterior / no hay siguiente). |
| D3 | **Regla de orden** de los gastos del presupuesto (aplicada en backend, ver "Regla de orden"). Fechas en orden **ascendente**. |
| D4 | **Precedencia:** fecha efectiva = `paymentDate ?? date`. Un gasto ya ejecutado que tiene `paymentDate` se ordena por `paymentDate`, no por su `date` real (la fila no se mueve al registrar la ejecución). |
| D5 | **Resaltado breve (≈1,5 s)** de la fila recién guardada en la edición inline, porque el nuevo orden puede moverla de posición. |
| D6 | **Encabezados:** la columna "Fecha" pasa a llamarse "Fecha ejecución" y se agrega "Fecha de pago". |

### Regla de orden

Sobre los gastos de **un** presupuesto, con `fechaEfectiva = paymentDate ?? date`:

1. **Arriba:** gastos **sin** fecha efectiva (planeados no ejecutados y sin
   `paymentDate`). Desempate: `createdAt` ascendente.
2. **Después:** el resto, por `fechaEfectiva` **ascendente** (comparación de
   strings `YYYY-MM-DD`). Desempates, en orden:
   a. planeados no ejecutados (`executionStatus === 'planned'`) antes que
      ejecutados/settled;
   b. `createdAt` ascendente.

Ejemplo (presupuesto de enero):

| Gasto | plannedAmount | amount/date | paymentDate | Posición |
|-------|---------------|-------------|-------------|----------|
| Mercado | 600.000 | — | — | 1 (grupo 1, creado antes) |
| Regalos | 200.000 | — | — | 2 (grupo 1) |
| Arriendo | 2.000.000 | 2.000.000 / 01-06 | 01-05 | 3 (efectiva 01-05) |
| Internet | 90.000 | — | 01-10 | 4 (efectiva 01-10, planeado) |
| Uber | — | 30.000 / 01-10 | — | 5 (efectiva 01-10, ejecutado) |
| Gimnasio | 150.000 | — | 01-20 | 6 |

## Alcance

**Incluye:**
- Columna `paymentDate` en `expenses` (migración explícita) y su exposición en
  la entidad, `CreateExpenseDto` y `UpdateExpenseDto` (`null` la borra).
- `GET /finances/budgets/:id` devuelve los gastos ya ordenados según la regla
  y dos campos nuevos: `previousBudget` y `nextBudget`
  (`{ id, name, month, year } | null`).
- `duplicate` de presupuesto y `duplicate` de gasto individual desplazan
  `paymentDate` al mes destino (día recortado al último del mes, igual que la
  lógica existente de `shiftDate`).
- UI del detalle de presupuesto: botones anterior/siguiente, columna "Fecha de
  pago" (lectura y edición inline), renombre de "Fecha" → "Fecha ejecución",
  resaltado de la fila guardada, campo opcional "Fecha de pago" en
  `PlannedExpenseForm`.
- MCP `todo-api`: `paymentDate` en `create_expense`/`update_expense`;
  descripciones de `get_budget`, `duplicate_budget` y `duplicate_expense`
  actualizadas; system prompt de finanzas.

**No incluye:**
- Mostrar o editar `paymentDate` en `ExpenseForm` / `ExpensesView` (vista de
  ejecución, no de planeación). Como `ExpenseForm` no envía el campo, un PATCH
  desde allí no lo borra. Se registra en `spec/backlog.md` como posible mejora.
- Ordenar `GET /finances/budgets` (lista) ni `GET /finances/expenses` /
  `list_expenses`: mantienen su orden actual.
- Asignar `paymentDate` a las cuotas de deuda autogeneradas (`debts.service.ts`):
  quedan en `null`.
- Atajos de teclado (←/→) para la navegación y prefetch del vecino.
- Alertas de "pago próximo / vencido" basadas en `paymentDate`.
- Crear el presupuesto de un mes inexistente desde la navegación.

## Impacto en el sistema

**Base de datos**
- Migración `backend/src/migrations/1787100000003-AddPaymentDateToExpenses.ts`
  (clase `AddPaymentDateToExpenses1787100000003`):
  `up` → `ALTER TABLE "expenses" ADD "paymentDate" date`;
  `down` → `ALTER TABLE "expenses" DROP COLUMN "paymentDate"`.
  Aditiva, sin default, sin backfill, sin índice (el orden se hace en memoria
  sobre los gastos de un solo presupuesto). Sin diferencias entre PG 16 (local)
  y PG 18 (Neon).

**Backend**
- `finances/entities/expense.entity.ts` — columna `paymentDate: string | null`.
- `finances/dto/create-expense.dto.ts` — `paymentDate?` (`@IsOptional() @IsDateString()`).
- `finances/dto/update-expense.dto.ts` — `paymentDate?: string | null`
  redeclarado fuera del `PartialType` (`@ValidateIf(v !== null)`), mismo patrón
  que `budgetId`.
- `finances/budget-expense-order.util.ts` (nuevo) — `sortBudgetExpenses()`,
  función pura con la regla de orden.
- `finances/budgets.service.ts` — tipos `BudgetNeighbor` y `BudgetDetail`
  ampliado; `findNeighbors(year, month)` privado (dos consultas
  `ORDER BY year, month LIMIT 1` apoyadas en `UQ_budgets_month_year`);
  `findOne()` ordena y adjunta vecinos; `duplicate()` desplaza `paymentDate`
  y completa los vecinos del presupuesto creado.
- `finances/expenses.service.ts` — `duplicate()` desplaza `paymentDate`.
- `mcp/mcp.service.ts` — ver "Evaluación MCP".

**Frontend**
- `types/index.ts` — `BudgetNeighbor`; `Budget.previousBudget?`/`nextBudget?`;
  `Expense.paymentDate`; `CreateExpenseDto.paymentDate?`;
  `UpdateExpenseDto.paymentDate?: string | null`.
- `components/finances/PlannedExpenseForm.tsx` — campo opcional "Fecha de pago"
  (`''` → `undefined`, nunca se envía string vacío).
- `pages/finances/BudgetDetailView.tsx` — navegación, columna nueva, edición
  inline de `paymentDate`, resaltado, reset de estado local al cambiar de `id`.
- Hooks y servicios: sin cambios. `useCreateExpense`/`useUpdateExpense` ya
  invalidan `['budgets']`, que cubre `['budgets', id]` y los vecinos.

**Documentación**
- `backend/CLAUDE.md` (tabla `Expense`, árbol de migraciones, tabla de tipos de
  fecha, sección "Presupuestos", tabla de tools MCP).
- `frontend/CLAUDE.md` (`PlannedExpenseForm`, ruta `/finances/budgets/:id`).
- `docs/mcps/README.md`, `docs/mcps/finanzas-personales.system-prompt.md`.

## Evaluación MCP

**¿Aplica MCP?** Sí.

- `paymentDate` es un dato de escritura que el agente de finanzas debe poder
  fijar al planear un mes ("el arriendo se paga el 5").
- El orden y los vecinos son datos de lectura nuevos en `get_budget`.

- **MCP existente a modificar:** `todo-api` — sin tools nuevas:
  - `create_expense`: `paymentDate: z.string().optional()` (YYYY-MM-DD).
  - `update_expense`: `paymentDate: z.string().nullable().optional()` (`null` la borra).
  - `get_budget`: la descripción documenta el orden de `expenses` y los campos
    `previousBudget`/`nextBudget`.
  - `duplicate_budget` / `duplicate_expense`: la descripción menciona que
    `paymentDate` se desplaza al mes destino.
- **MCP nuevo a crear:** ninguno.
- **System prompt afectado:** `docs/mcps/finanzas-personales.system-prompt.md`
  (semántica fecha de pago ≠ fecha de ejecución, orden del presupuesto).
- **Fase de MCP en este spec:** Fase 4 (ejecuta `@mcp-builder`).

## Fases de implementación

### Fase 1 — Pruebas en rojo (entregadas con este spec)
- [x] `docs/testing/test-038-navegacion-presupuestos-y-orden-gastos.md` — casos `TC-038-*` y `TC-MCP-038-*`.
- [x] `backend/test/e2e-038-navegacion-presupuestos-y-orden-gastos.e2e-spec.ts`.
- [x] `backend/src/finances/budget-expense-order.util.spec.ts` (unit de la regla de orden).

### Fase 2 — Esquema y DTOs (backend)
- [x] Migración `1787100000003-AddPaymentDateToExpenses.ts` creada. Ensayada en una rama de Neon (AC-8: 377 filas, 0 con `paymentDate`); no corrida en local (sin BD).
- [x] `expense.entity.ts`: columna `paymentDate` con comentario (fecha planeada de pago, independiente de `date`).
- [x] `create-expense.dto.ts`: `paymentDate?` con `@IsOptional() @IsDateString() @ApiPropertyOptional`.
- [x] `update-expense.dto.ts`: omitir `paymentDate` del `PartialType` y redeclararlo `string | null`.
- [x] Verificar que `create`/`update` de `ExpensesService` lo persisten sin lógica extra y que `assertConsistent` no cambia.

### Fase 3 — Orden y vecinos (backend)
- [x] `budget-expense-order.util.ts` con `sortBudgetExpenses()` (pone en verde el unit test).
- [x] `budgets.service.ts`: `BudgetNeighbor`, `BudgetDetail` ampliado, `findNeighbors()`; `findOne()` aplica `withExecutionStatus` → `sortBudgetExpenses` → vecinos.
- [x] `budgets.service.ts → duplicate()`: copia `paymentDate` desplazado; el `BudgetDetail` devuelto incluye vecinos del presupuesto destino.
- [x] `expenses.service.ts → duplicate()`: copia `paymentDate` desplazado.
- [x] Swagger: documentar `previousBudget`/`nextBudget` y `paymentDate`.

### Fase 4 — MCP: actualizar `todo-api`
- [x] `create_expense` / `update_expense` aceptan `paymentDate` (mismos campos que el DTO real).
- [x] Descripciones de `get_budget`, `duplicate_budget`, `duplicate_expense`.
- [x] Actualizar entrada en `docs/mcps/README.md`.
- [x] Actualizar `docs/mcps/finanzas-personales.system-prompt.md`.
- [x] Verificar que el MCP responde correctamente (casos MCP del e2e en verde).

### Fase 5 — Frontend
- [x] Leer `frontend/DESIGN.md` y las skills `react-best-practices`, `react-hook-form`, `zod`, `tailwind-css-patterns`, `accessibility`.
- [x] `types/index.ts`: tipos nuevos/ampliados.
- [x] `PlannedExpenseForm.tsx`: campo "Fecha de pago" opcional.
- [x] `BudgetDetailView.tsx`:
  - [x] Botones anterior/siguiente en el header (`aria-label` con mes y año destino, `disabled` si el vecino es `null` o hay una fila en edición).
  - [x] Reset del estado local (edición, modales, `duplicateSuccess`) al cambiar de `id` (`key={id}`), incluido `PlannedExpenseForm`.
  - [x] Columna "Fecha de pago" (lectura + edición inline); "Fecha" → "Fecha ejecución"; ajustar `colSpan` del `tfoot`.
  - [x] `EditState.paymentDate`; `saveEditing` envía `null` si se vació un valor existente.
  - [x] Resaltado ≈1,5 s de la fila recién guardada (D5), legible en claro y oscuro.
- [x] `npm run build` en `frontend/` OK; `npm run lint` sin errores nuevos (4 preexistentes en Login, ExpensesView, auth.service).

### Fase 6 — Documentación
- [x] `backend/CLAUDE.md` y `frontend/CLAUDE.md` (ver "Impacto en el sistema").
- [x] `spec/backlog.md`: `paymentDate` en `ExpenseForm`/`ExpensesView` como mejora diferida.

### Fase 7 — Pruebas y revisión
- [x] Pruebas automáticas: `npm run test` (unit de `finances` 41/41) y `e2e-038` (14/14, contra una rama de Neon ya eliminada). `e2e-037` pasó (rama de Neon); `e2e-035` 44/46: los 2 fallos (AC-9 deudas) se atribuyen a la paginación sobre datos reales de la copia de producción y están en `spec/backlog.md`. No se corrió la suite e2e completa (sin base local; los e2e fijan `localhost:5433`). Decisión del usuario 2026-12-09.
- [x] Ronda manual de `test-038` (8/9 aprobados, ejecutada por Claude en el navegador a pedido del usuario, 2026-12-09). Modo claro no verificado (decisión del usuario: omitir). `TC-MCP-038-002` queda pendiente para después del despliegue.
- [x] `@reviewer`: APROBADO (hallazgo mayor —desempate por `id`— corregido; validación de formato de `paymentDate` en el MCP aplicada).

## Criterios de aceptación

- **AC-1** Un gasto puede crearse y editarse con `paymentDate` (REST y UI);
  `PATCH` con `paymentDate: null` la borra; una fecha inválida responde 400.
  `paymentDate` no altera `executionStatus` ni los CHECK existentes.
- **AC-2** `GET /finances/budgets/:id` devuelve `expenses` en el orden de la
  "Regla de orden" (incluidos los desempates y la precedencia D4).
- **AC-3** `GET /finances/budgets/:id` devuelve `previousBudget` y `nextBudget`
  con el presupuesto existente más cercano, saltando meses vacíos y cruzando
  años; `null` en los extremos.
- **AC-4** `duplicate` de presupuesto copia `paymentDate` desplazado al mes
  destino (día recortado al último del mes); `duplicate` de gasto individual
  también.
- **AC-5** En la UI, los botones anterior/siguiente llevan al presupuesto
  vecino, se deshabilitan en los extremos y el estado de edición no se arrastra
  de un presupuesto a otro.
- **AC-6** En la UI, la tabla muestra "Fecha de pago" y "Fecha ejecución", los
  gastos aparecen en el orden de la regla y, tras guardar una edición inline,
  la fila se reubica y queda resaltada brevemente.
- **AC-7** El agente puede invocar `create_expense`/`update_expense` con
  `paymentDate` (incluido `null` en update) y `get_budget` devuelve los gastos
  ordenados con `previousBudget`/`nextBudget`.
- **AC-8** Las filas existentes no cambian: tras la migración todas tienen
  `paymentDate = null` (verificado en el ensayo de migración, no en e2e).

## Pruebas asociadas
- **Manuales:** `docs/testing/test-038-navegacion-presupuestos-y-orden-gastos.md` — `TC-038-001`…`TC-038-007`, `TC-MCP-038-001`…`TC-MCP-038-002`.
- **Automáticas (backend):**
  - `backend/test/e2e-038-navegacion-presupuestos-y-orden-gastos.e2e-spec.ts` — AC-1…AC-4 y AC-7.
  - `backend/src/finances/budget-expense-order.util.spec.ts` — regla de orden pura (AC-2).

## Aprobación de implementación
> Claude no escribe código de implementación hasta que esta sección esté marcada.
- [x] Paquete (spec + pruebas) aprobado por el usuario
- **Fecha de aprobación:** 2026-12-09
