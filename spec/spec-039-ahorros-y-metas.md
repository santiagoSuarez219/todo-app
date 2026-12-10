# spec-039 — [DONE] Ahorros: fondo general, aportes/retiros y metas de compra
> Estado inicial obligatorio: `[NOT STARTED]`.
> Actualizar a `[IN PROGRESS]`, `[TESTING]` o `[DONE]` según avance.

**Rama:** `feature/savings-and-goals`
**Fecha de redacción:** 2026-12-09

## Contexto

El ahorro es plata que se destina cada mes para cubrir ciertos gastos e
imprevistos. Hoy existe el tipo de gasto `ahorro` (`ExpenseType`), pero es solo
una etiqueta: no hay saldo de ahorros, no se distingue la plata que **entra** al
ahorro de la que **sale** de él, y el presupuesto no dice cuánto hay que sacar
de los ahorros en el mes. Si un gasto pagado con ahorros se registra como gasto
normal, además, se cuenta dos veces: una al aportar y otra al gastar.

Tampoco hay forma de planear una **compra grande a varios meses** (un viaje,
tecnología…) como un proyecto: definir cuánto cuesta, en cuántos meses se
junta, ver el avance y registrar la compra al final. La lista de deseos
(`Purchase`) registra el deseo, pero no el plan para pagarlo.

## Decisiones tomadas con el usuario (2026-12-09)

| # | Decisión |
|---|----------|
| D1 | **Fondo general + metas.** Hay un fondo general (imprevistos y gastos ocasionales) y cada meta de compra tiene su propio saldo acumulado. |
| D2 | **Movimiento de ahorro.** Todo gasto `ahorro` es un **aporte** (gasto planeado que aumenta los ahorros) o un **retiro** (gasto que sale de los ahorros). Si no se indica, es aporte. |
| D3 | **Retiros fuera de los totales del mes.** Un retiro no suma a `plannedTotal`, `executedTotal`, `variance`, `pendingPlannedTotal`, `unplannedTotal` ni `byType`, porque esa plata ya se contó al aportar. Se muestran en un bloque propio, "A sacar de ahorros este mes". Los aportes siguen contando como gasto del mes. |
| D4 | **Aportes de metas automáticos, como las deudas** (spec-026): la meta define objetivo, mes/año de inicio y número de meses. Se materializa un aporte planeado por mes en el presupuesto del mes, y si el presupuesto no existe, se crea. |
| D5 | **Saldo inicial manual** del fondo general, editable. Saldo = inicial + aportes ejecutados − retiros ejecutados. Solo cuentan los movimientos **ejecutados** (`amount`/`date`); el saldo proyectado incluye además los planeados. |
| D6 | **Vínculo opcional con la lista de deseos.** Una meta puede crearse desde un deseo `pendiente` (con datos precargados) y queda vinculada. Al registrar la compra, el deseo pasa a `comprado`. Un deseo no puede tener dos metas activas. |
| D7 | **Cerrar y ajustar.** Registrar la compra de una meta crea **un** retiro ejecutado por el valor real, borra los aportes sin ejecutar del mes en curso en adelante y marca la meta `completada`. El sobrante se suma al fondo general y el faltante se descuenta de él (ver "Modelo de saldos"). |
| D8 | **Migración: todos los gastos `ahorro` existentes pasan a ser `aporte`.** Los totales históricos no cambian; si alguno era un retiro, se reclasifica a mano. |
| D9 | **Editar una meta redistribuye lo que falta:** (objetivo − Σ aportes de meses ≤ mes actual, ejecutados o planeados) ÷ meses futuros restantes, con el redondeo en el último. Devuelve 400 si no quedan meses futuros. |
| D10 | **Compra y cancelación borran también el aporte del mes en curso** si no está ejecutado (a diferencia de `payOff` de deudas). Los aportes no ejecutados de meses pasados se quedan como historial. |
| D11 | **Los retiros pagados con tarjeta suman en `cardTotals`**: el total por tarjeta refleja la factura real. |

### Decisiones técnicas propuestas (incluidas en la aprobación del paquete)

| # | Propuesta |
|---|-----------|
| T1 | Los aportes de meta se numeran **reutilizando `installmentNumber`** (hoy solo lo usan las deudas), con un índice único parcial `(savingsGoalId, installmentNumber)`. La UI decide entre "cuota" y "aporte" según `debt`/`savingsGoal`. |
| T2 | El saldo inicial vive en una **tabla singleton `savings_fund`** (`id = 1`, con CHECK). Si fuera un gasto o un ingreso, contaminaría los totales del mes, `duplicate()` y el borrado en cascada de presupuestos. |
| T3 | En un **aporte materializado** (`savingsGoalId` + `installmentNumber`) no se pueden cambiar `type`, `savingsMovement` ni `savingsGoalId` (400). Montos, fechas y ejecución sí se editan. |
| T4 | **Refactor menor:** extraer `findOrCreateBudget`/`autoBudgetName` de `debts.service.ts` a `budget-calendar.util.ts`, compartido con las metas. `debts.service.spec.ts` sigue en verde sin modificarse. |
| T5 | **Chip de movimiento sin tokens nuevos:** el aporte usa el chip verde de `ahorro` con ↑ y el retiro un chip neutro con borde (patrón `ModeBadge`) con ↓. Se documenta en `frontend/DESIGN.md`. |
| T6 | La relación meta → deseo se resuelve en el frontend con `useSavingsGoals()` (mapa `purchaseId → goal`); el contrato de `purchases` no cambia. |

### Modelo de saldos

- `totalBalance` = `fund.initialBalance` + Σ aportes ejecutados − Σ retiros
  ejecutados, sobre **todos** los gastos `ahorro`, tengan o no meta.
- `balance(meta)` = Σ aportes ejecutados vinculados − Σ retiros ejecutados vinculados.
- `earmarkedBalance` = Σ `balance` de las metas **activas**.
- `fund.balance` (fondo general) = `totalBalance` − `earmarkedBalance`.
- Los saldos proyectados aplican la misma fórmula con `amount ?? plannedAmount`.

Consecuencias, sin lógica extra: cuando una meta se completa o se cancela,
deja de estar apartada y su saldo final (positivo si sobró, negativo si faltó)
pasa al fondo. Un aporte o retiro sin meta es del fondo. Al borrar una meta,
sus aportes desasociados pasan al fondo. El invariante
`totalBalance = fund.balance + earmarkedBalance` se cumple siempre.

## Alcance

**Incluye**
- Campo `Expense.savingsMovement` (`aporte | retiro`) y vínculo `Expense.savingsGoalId`.
- Entidades `SavingsGoal` y `SavingsFund` (singleton); endpoints de resumen,
  fondo y CRUD de metas, más las acciones `purchase` y `cancel`.
- Totales del presupuesto sin retiros + bloque `savingsWithdrawals`.
- Filtros `type`, `savingsMovement` y `savingsGoalId` en `GET /finances/expenses`.
- Página `/finances/savings`, detalle de meta `/finances/savings/goals/:id`,
  selector Aporte/Retiro y meta en los formularios de gasto, bloque en el
  presupuesto y acción "Crear meta" en la lista de deseos.
- Herramientas MCP en `todo-api` (ver "Evaluación MCP").

**No incluye** (posibles mejoras, a `spec/backlog.md`)
- `sync-contributions` idempotente (equivalente a `sync-budget-items` de deudas).
- Reabrir metas completadas o canceladas.
- Aportes extraordinarios con regeneración automática del calendario.
- Completar una meta automáticamente al alcanzar el objetivo: una meta sigue
  `activa` hasta que se registra la compra o se cancela.
- Vincular el ahorro a una `Account` real.
- Varios bolsillos libres además del fondo general.

## Impacto en el sistema

**Base de datos.** Una migración nueva, `1787100000004-AddSavingsAndGoals.ts`, que en orden:
1. crea el enum `savingsMovement` y la columna nullable en `expenses`;
2. hace el backfill `ahorro` → `aporte` (D8);
3. agrega `CHK_expenses_savings_movement`: `("type" = 'ahorro') = ("savingsMovement" IS NOT NULL)`;
4. crea `savings_goals_status_enum` (`activa | completada | cancelada`) y la tabla `savings_goals`, con FK `purchaseId` → `purchases` `ON DELETE SET NULL` y el índice único parcial `UQ_savings_goals_active_purchase` (`WHERE status = 'activa'`);
5. agrega `expenses.savingsGoalId` (FK `ON DELETE SET NULL`), `CHK_expenses_savings_goal_type` (`savingsGoalId IS NULL OR type = 'ahorro'`), `UQ_expenses_goal_contribution` (parcial) e `IDX_expenses_savingsGoalId`;
6. crea `savings_fund` (`id smallint = 1` con CHECK, `initialBalance decimal(12,2) default 0`, `initialBalanceDate date null`) e inserta la fila semilla.

El `down` es simétrico. Hay que ensayar la migración en una rama de Neon (producción corre Postgres 18).

**Entidad `SavingsGoal` (`savings_goals`):** `id`, `name`, `targetAmount` (> 0), `totalMonths` (1–120),
`startMonth`/`startYear`, `status`, `purchase?`, `notes?`, `completedAt?`, `cancelledAt?`, `createdAt`/`updatedAt`.
Campos derivados al leer: `contributedAmount`, `withdrawnAmount`, `balance`,
`projectedBalance`, `progressPct`, `contributionsExecuted`/`contributionsTotal`,
`nextContribution`, `isFullyFunded`.

**Calendario de aportes:**
- El aporte k vale `round2(targetAmount / totalMonths)`; el último absorbe el redondeo, así la suma es exactamente el objetivo.
- Descripción: `"Aporte k/N — <nombre>"`.
- Cada aporte es `type: ahorro`, `savingsMovement: aporte`, con `plannedAmount` y `amount`/`date` en null.

**Backend (`backend/src/`).**
- `common/enums/savings-movement.enum.ts` y `savings-goal-status.enum.ts`.
- `finances/entities/savings-goal.entity.ts`, `savings-fund.entity.ts` y `expense.entity.ts` (columna, relación, `@Check`, `@Index`).
- `finances/dto/`:
  - nuevos: `create-savings-goal`, `update-savings-goal` (sin `purchaseId` ni `status`), `purchase-savings-goal` (`amount`, `date`, `description?`, `creditCardId?`), `savings-goals-query` (`status?`) y `update-savings-fund` (`initialBalance? ≥ 0`, `initialBalanceDate?: string | null`);
  - modificados: `create-expense`, `update-expense` (`savingsGoalId: string | null`) y `expenses-query`.
- `finances/expenses.service.ts`:
  - `resolveSavingsFields()`: default `aporte`; 400 si llega movimiento o meta con otro tipo; 404 si la meta no existe; 400 si la meta no está activa; bloqueo T3;
  - en `update`, si el tipo deja de ser `ahorro`, limpia ambos campos;
  - join `savingsGoal` y filtros nuevos;
  - `duplicate()` copia `savingsMovement`, pero no la meta ni `installmentNumber`.
- `finances/budgets.service.ts`:
  - helper `isWithdrawal`; los totales y `byType` excluyen retiros; `cardTotals` los incluye (D11);
  - `savingsWithdrawals { planned, executed, pending, count }` en `MonthlySummary` y `BudgetDetail`; `findAll` → `plannedTotal` sin retiros;
  - `duplicate()` excluye los gastos con meta y **copia `savingsMovement`** (obligatorio por el CHECK).
- `finances/budget-calendar.util.ts` (T4), `savings-balance.util.ts` (funciones puras: calendario, redistribución, saldos).
- `finances/savings-goals.service.ts` + `savings-goals.controller.ts` (`finances/savings/goals`), `savings.service.ts` + `savings.controller.ts` (`finances/savings`), registro en `finances.module.ts`.
- `mcp/mcp.service.ts` (Fase 6).

**Contratos REST nuevos:**

| Método | Ruta | Descripción |
|--------|------|-------------|
| `GET` | `/finances/savings/summary` | `{ fund: { initialBalance, initialBalanceDate, balance, projectedBalance }, earmarkedBalance, earmarkedProjectedBalance, totalBalance, projectedTotalBalance, activeGoalsCount }` |
| `PATCH` | `/finances/savings/fund` | Edita el saldo inicial; devuelve el shape de `summary.fund` |
| `GET` | `/finances/savings/goals?status=` | Lista de metas con los campos derivados |
| `GET` | `/finances/savings/goals/:id` | Detalle con los derivados, más `movements` (aportes y retiros vinculados, con `budget`) y `purchase` (`{ id, description, status }`) |
| `POST` | `/finances/savings/goals` | Crea la meta y materializa N aportes en una transacción. Con `purchaseId`: 404 si no existe, 400 si no está `pendiente`, 409 si ya tiene una meta activa |
| `PATCH` | `/finances/savings/goals/:id` | Si cambian objetivo o calendario, redistribuye solo los aportes futuros (D9); si cambia el nombre, propaga la descripción a todos sus aportes. 400 si la meta no está activa y se toca el calendario |
| `DELETE` | `/finances/savings/goals/:id` | Desasocia los aportes de meses ≤ actual y los retiros vinculados; borra los aportes futuros. 204 |
| `POST` | `/finances/savings/goals/:id/purchase` | D7 + D10. El retiro se ubica en un presupuesto por auto-vínculo según `date`, sin crear presupuesto. El deseo vinculado pasa a `comprado`. Devuelve `{ goal, expenseId, contributionsRemoved, fundAdjustment }`. 400 si la meta no está activa |
| `POST` | `/finances/savings/goals/:id/cancel` | Borra los aportes sin ejecutar del mes actual en adelante y marca la meta `cancelada` (D10). No toca el deseo. 400 si la meta no está activa |

**Cambio de contrato:**
- `GET /finances/budgets/monthly-summary` y `GET /finances/budgets/:id`: retiros fuera de los totales y de `byType`; nuevo campo `savingsWithdrawals`. `byType.ahorro` pasa a ser solo aportes. `expenses` del detalle sigue incluyendo las filas de retiro.
- `Expense` gana `savingsMovement` y `savingsGoal: { id, name } | null`.

**Frontend (`frontend/src/`).**
- `types/index.ts`: `SavingsMovement`, `SavingsGoalStatus`, `Expense`/DTOs ampliados, `SavingsWithdrawals`, `SavingsGoal`, `SavingsGoalDetail`, DTOs de meta y fondo, `SavingsSummary`.
- Servicios: `services/finances/savings.service.ts`, `savings-goals.service.ts`, y filtros nuevos en `expenses.service.ts`.
- Hooks:
  - `hooks/finances/useSavings.ts` y `useSavingsGoals.ts`, con query keys `['savings','summary']`, `['savings','goals',status ?? 'all']` y `['savings','goals',id]`;
  - invalidaciones: las mutations de metas invalidan `['savings']`, `['budgets']` y `['expenses']` (`purchase` también `['purchases']`); las mutations de `useExpenses.ts`, `useDeleteBudget` y `useDuplicateBudget` también invalidan `['savings']`.
- Componentes: `SavingsGoalCard`, `SavingsGoalForm` (RHF + Zod, precargable desde un `Purchase`), `SavingsGoalPurchaseForm` (muestra el saldo de la meta y el ajuste estimado al fondo), `SavingsFundForm` y `SavingsMovementBadge`.
- Páginas:
  - `pages/finances/SavingsView.tsx` (`/finances/savings`): saldo total, fondo general, apartado en metas y proyectado; editor del saldo inicial; metas activas, más completadas y canceladas colapsables; movimientos del fondo del mes;
  - `pages/finances/SavingsGoalDetailView.tsx` (`/finances/savings/goals/:id`): progreso, calendario de aportes, movimientos y acciones (Editar, Registrar compra, Cancelar, Eliminar con `ConfirmDialog`). En una meta completada muestra "Sobrante enviado al fondo: X" o "Cubierto por el fondo: X".
- `App.tsx` (rutas), `Sidebar.tsx` (enlace "Ahorros"), `FinancesDashboard.tsx` (tarjeta).
- `ExpenseForm.tsx` y `PlannedExpenseForm.tsx`: con tipo `ahorro`, selector Aporte/Retiro (por defecto Aporte) y meta activa opcional; ambos se limpian al cambiar de tipo.
- `ExpenseCard.tsx`: badge de movimiento y nombre de la meta.
- `BudgetDetailView.tsx`:
  - badge de movimiento y selector en la edición inline (bloqueado en aportes materializados);
  - bloque "A sacar de ahorros este mes" (planeado, ejecutado y pendiente), solo si `count > 0`;
  - la advertencia de borrado menciona los aportes de meta.
- `PurchaseCard.tsx` / `PurchasesView.tsx`: acción "Crear meta" (deseo `pendiente` sin meta activa) y chip "Meta: <nombre>" (T6).
- `frontend/DESIGN.md`: chip de movimiento (T5).

**Documentación:** `backend/CLAUDE.md`, `frontend/CLAUDE.md`, el `CLAUDE.md` raíz (entidades y rutas), `docs/mcps/README.md`, `docs/mcps/finanzas-personales.system-prompt.md` y `docs/mcps/finanzas-personales.capacidades.md`.

## Evaluación MCP

> Sección preliminar del arquitecto; `@mcp-builder` la completa abajo.

**¿Aplica MCP?** Sí. La funcionalidad expone datos que el agente de finanzas
necesita consultar (saldo del fondo, metas, retiros del mes) y acciones que
debe poder ejecutar (crear una meta, registrar la compra, clasificar un gasto
como aporte o retiro). Además cambia el contrato de tools existentes.

- **MCP existente a modificar:** `todo-api`.
- **MCP nuevo a crear:** ninguno.
- **System prompt afectado:** `docs/mcps/finanzas-personales.system-prompt.md`
  (+ `finanzas-personales.capacidades.md`).
- **Fase de MCP en este spec:** Fase 6.

### Evaluación MCP — diseño detallado (@mcp-builder)

**Decisión:** extender `todo-api` (sin MCP nuevo). Respuesta a la tabla de criterios: lectura sí (saldos, metas, retiros del mes), acción sí (crear/ajustar/comprar/cancelar metas, clasificar aporte/retiro), dominio relacionado existente sí (gastos, presupuestos, lista de deseos; las metas siguen el patrón de deudas), system prompt afectado sí (`finanzas-personales`; `asistente-personal` no cambia).

**Principios de diseño**
- Los schemas Zod replican los DTOs REST del spec (misma validación, mismos nombres), y el `McpService` proyecta sobre los servicios (`ExpensesService`, `BudgetsService`, `SavingsService`, `SavingsGoalsService`) sin lógica propia. `SavingsService` y `SavingsGoalsService` se inyectan en el constructor de `McpService` y se exportan desde `FinancesModule` (el mismo mecanismo ya usado con `DebtsService`).
- Las reglas de negocio (400/404/409, bloqueo T3, solo metas `activa`) las aplica el servicio; el MCP no las duplica con `.refine()`. Los errores llegan como resultado con `isError: true` (trampa 3 de `capacidades.md`).
- Identificador siempre `id` en las tools nuevas (no repetir la inconsistencia `debtId`/`expenseId`).
- Los esquemas de input son `z.object({...}).strict()` vía `registerTool`, igual que `create_expense`.
- Rate limit global de 10 req/min: cada acción es **una** llamada (p. ej. `create_savings_goal` materializa los N aportes en el servidor; el agente no debe crearlos con `create_expense`).

#### Tools existentes a modificar (9)

| Tool | Cambio de schema Zod | Cambio de descripción |
|------|----------------------|-----------------------|
| `create_expense` | Añadir a `inputSchema`: `savingsMovement: z.enum(['aporte','retiro']).optional()` y `savingsGoalId: z.string().uuid().optional()`. Sin `.refine()` nuevo: el servicio responde 400 si llegan con `type` distinto de `ahorro`, 404 si la meta no existe y 400 si no está `activa`. Si `type = 'ahorro'` y se omite el movimiento, se asigna `aporte` | Explicar que todo gasto `ahorro` es aporte (aumenta ahorros, cuenta como gasto del mes) o retiro (sale de ahorros, **no** suma a los totales del mes). `savingsGoalId` vincula el movimiento a una meta activa. No usar para crear aportes de una meta: los materializa `create_savings_goal` |
| `update_expense` | Añadir: `savingsMovement: z.enum(['aporte','retiro']).optional()` y `savingsGoalId: z.string().uuid().nullable().optional()` (`null` desvincula, igual que `budgetId`). El servicio limpia ambos campos si `type` deja de ser `ahorro` y bloquea (400) cambiar `type`, `savingsMovement` o `savingsGoalId` en un aporte materializado (T3) | Mencionar el bloqueo T3 y que `savingsGoalId: null` desvincula |
| `list_expenses` | Añadir: `type: z.enum(['basico','lujo','ahorro','pago_deuda','trabajo']).optional()`, `savingsMovement: z.enum(['aporte','retiro']).optional()`, `savingsGoalId: z.string().uuid().optional()` (nuevos filtros de `expenses-query`) | Documentar los tres filtros y que cada gasto devuelve `savingsMovement` y `savingsGoal: {id,name} \| null` |
| `get_expense` | Ninguno | Mencionar `savingsMovement` y `savingsGoal` en la respuesta |
| `get_budget` | Ninguno | Aclarar que `plannedTotal`, `executedTotal`, `variance` y `byType` **excluyen los retiros**; que la respuesta incluye `savingsWithdrawals {planned, executed, pending, count}`; que `expenses` sí contiene las filas de retiro; y que `byType.ahorro` son solo aportes |
| `get_monthly_expense_summary` | Ninguno | Igual que `get_budget`: totales y `byType` sin retiros, `savingsWithdrawals` presente, `cardTotals` **sí** incluye retiros pagados con tarjeta (D11) |
| `duplicate_budget` | Ninguno | Los aportes de meta no se copian (se materializan solos); los demás gastos `ahorro` conservan `savingsMovement`; `delete_budget`/duplicación afectan solo el plan |
| `duplicate_expense` | Ninguno | Copia `savingsMovement`, pero no `savingsGoalId` ni `installmentNumber` |
| `delete_budget` | Ninguno | Advertir que el borrado en cascada incluye los aportes de meta del mes (incluidos los ejecutados) y por tanto baja el saldo de la meta |

> `update_purchase` no cambia de contrato: pasar un deseo con meta activa a `comprado` a mano es posible, pero la vía recomendada es `purchase_savings_goal`, que lo hace en la misma transacción. Se documenta en el system prompt.

#### Tools nuevas (8)

| Tool | Tipo | Input Zod (`.strict()`) | Output | Reutiliza |
|------|------|-------------------------|--------|-----------|
| `get_savings_summary` | lectura | `{}` | `{ fund: { initialBalance, initialBalanceDate, balance, projectedBalance }, earmarkedBalance, earmarkedProjectedBalance, totalBalance, projectedTotalBalance, activeGoalsCount }` | `SavingsService.getSummary()` — `GET /finances/savings/summary` |
| `update_savings_fund` | escritura | `initialBalance: z.number().min(0).optional()`, `initialBalanceDate: z.string().date().nullable().optional()`. Al menos un campo (`.refine`, mismo criterio de `update_*`) | Mismo shape que `summary.fund` | `SavingsService.updateFund()` — `PATCH /finances/savings/fund` |
| `list_savings_goals` | lectura | `status: z.enum(['activa','completada','cancelada']).optional()` | `SavingsGoal[]` con derivados (`contributedAmount`, `withdrawnAmount`, `balance`, `projectedBalance`, `progressPct`, `contributionsExecuted`/`contributionsTotal`, `nextContribution`, `isFullyFunded`) | `SavingsGoalsService.findAll(status)` — `GET /finances/savings/goals` |
| `get_savings_goal` | lectura | `id: z.string().uuid()` | Detalle: derivados + `movements` (aportes y retiros con `budget`) + `purchase {id, description, status} \| null` | `SavingsGoalsService.findOne(id)` — `GET /finances/savings/goals/:id` |
| `create_savings_goal` | escritura | `name: z.string().min(1).max(255)`, `targetAmount: z.number().positive()`, `totalMonths: z.number().int().min(1).max(120)`, `startMonth: z.number().int().min(1).max(12)`, `startYear: z.number().int().min(2000)`, `purchaseId: z.string().uuid().optional()`, `notes: z.string().optional()`. La precarga de nombre/monto desde el deseo es de la UI; en MCP `name` y `targetAmount` son obligatorios | La meta creada con derivados. Materializa N aportes planeados `"Aporte k/N — <nombre>"` y crea los presupuestos que falten; 404 / 400 / 409 según `purchaseId` (AC-15) | `SavingsGoalsService.create(dto)` — `POST /finances/savings/goals` |
| `update_savings_goal` | escritura | `id: z.string().uuid()`, `name?`, `targetAmount?` (positivo), `totalMonths?` (1–120), `startMonth?`, `startYear?`, `notes?: z.string().nullable()`. Sin `purchaseId` ni `status` (igual que `update-savings-goal`) | La meta actualizada. Redistribuye solo los aportes futuros (D9); 400 si no quedan meses futuros o la meta no está activa y se toca el calendario | `SavingsGoalsService.update(id, dto)` — `PATCH /finances/savings/goals/:id` |
| `purchase_savings_goal` | acción | `id: z.string().uuid()`, `amount: z.number().positive()`, `date: z.string().date()`, `description: z.string().min(1).max(255).optional()`, `creditCardId: z.string().uuid().optional()` | `{ goal, expenseId, contributionsRemoved, fundAdjustment }`. Crea un retiro ejecutado, borra los aportes sin ejecutar del mes en curso en adelante, marca `completada` y pasa el deseo vinculado a `comprado`; 400 si no está activa | `SavingsGoalsService.purchase(id, dto)` — `POST /finances/savings/goals/:id/purchase` |
| `cancel_savings_goal` | acción | `id: z.string().uuid()` | La meta con `status: 'cancelada'`; borra los aportes sin ejecutar del mes actual en adelante y su saldo vuelve al fondo; 400 si no está activa | `SavingsGoalsService.cancel(id)` — `POST /finances/savings/goals/:id/cancel` |

**`delete_savings_goal`: NO se expone** (queda solo en REST/UI), siguiendo el precedente de deudas (`delete_debt` no existe). Justificación: (1) mínimo privilegio: el borrado desasocia aportes y retiros hacia el fondo y elimina aportes futuros, y el agente ya cubre su necesidad real con `cancel_savings_goal`, que es el cierre con la semántica esperada (sin tocar el deseo); (2) es una operación difícil de deshacer que reclasifica saldos; (3) coherencia: tampoco se exponen `update_debt`/`delete_debt`. Si el usuario quiere que el agente pueda borrar metas, se añade después como tool explícita con advertencia (decisión a confirmar al aprobar el spec).

**Totales tras el cambio:** el dominio financiero pasa de 42 a **50** tools (8 nuevas) y el servidor de 69 a **77**. Ninguna tool se elimina ni se renombra.

#### Cambios documentales

- **`docs/mcps/finanzas-personales.system-prompt.md`**:
  - *Modelo de datos → Gastos*: añadir `savingsMovement` (`aporte | retiro`, default `aporte` si `type = ahorro`, `null` en otros tipos), `savingsGoal`, y redefinir `ahorro` como "aporte a ahorros o retiro de ahorros" (líneas ~35 y ~58; tabla de clasificación de PDF ~310: retiros desde ahorros se registran como `ahorro` + `retiro`, no como gasto normal, para no contar dos veces).
  - *Modelo de datos*: nuevas subsecciones "Ahorros (fondo general)" y "Metas de ahorro" (calendario automático como deudas, saldos, D3/D5/D7/D9/D10, invariante `totalBalance = fund.balance + earmarkedBalance`).
  - *Herramientas disponibles*: nueva subsección "Ahorros y metas" con las 8 tools; actualizar Gastos (nuevos parámetros/filtros) y Presupuestos (`savingsWithdrawals`).
  - *Reglas de comportamiento*: nueva subsección "Ahorros y metas" (no crear aportes de meta con `create_expense`; confirmar con el usuario antes de `purchase_savings_goal` y `cancel_savings_goal`, explicando el efecto sobre el fondo; si el usuario menciona pagar algo "con ahorros" proponer `retiro`; los retiros no se suman a los totales; preferir `purchase_savings_goal` a `update_purchase` para marcar `comprado` un deseo con meta).
  - *Flujos frecuentes*: añadir "Crear una meta desde un deseo", "Registrar la compra de una meta" y "Consultar cuánto tengo ahorrado".
  - *Lo que no puedes hacer*: eliminar metas (solo UI), reabrir metas completadas/canceladas, editar el calendario de aportes uno a uno por meta (solo montos/ejecución), vincular ahorros a cuentas.
- **`docs/mcps/finanzas-personales.capacidades.md`**: encabezado y fecha (50 tools), sección "Gastos" con los parámetros nuevos (`savingsMovement`, `savingsGoalId`, filtros de `list_expenses`), nueva sección "Ahorros y metas — 8 herramientas", `get_budget`/`get_monthly_expense_summary` con `savingsWithdrawals`, "Lo que el MCP no puede hacer" (borrar metas, reabrir, `sync-contributions`) y trampas (los retiros no suman a los totales aunque aparezcan en `expenses`; `create_expense` con `savingsGoalId` solo acepta metas activas).
- **`docs/mcps/README.md`**: fila de `todo-api` ya cubre "dominio financiero"; añadir "ahorros y metas" al propósito, nota `> spec-039:` (8 tools nuevas, 9 modificadas, retiros fuera de los totales), y actualizar los conteos (42 → 50 financieras; 69 → 77 totales).
- **`docs/mcps/asistente-personal.system-prompt.md`**: sin cambios (no consume tools financieras).
- **`backend/CLAUDE.md`** (Fase 7): tabla de tools MCP y la nota de que no existe `delete_savings_goal`.

#### Casos `TC-MCP-039-NNN` propuestos (para `@tester`)

Todos contra `todo-api` en desarrollo, con datos de prueba creados y limpiados vía API. Observación operativa: rate limit de 10 req/min, agrupar los casos por tandas.

| ID | Tool | Input | Output esperado |
|----|------|-------|-----------------|
| TC-MCP-039-001 | `get_savings_summary` | `{}` | Contiene `fund`, `earmarkedBalance`, `totalBalance`, `projectedTotalBalance`, `activeGoalsCount`; cumple `totalBalance = fund.balance + earmarkedBalance` |
| TC-MCP-039-002 | `update_savings_fund` | `{ initialBalance: 500000, initialBalanceDate: "2026-12-01" }` y luego `get_savings_summary` | Devuelve el shape de `fund` con 500000; el resumen refleja el nuevo `fund.initialBalance` y `totalBalance` |
| TC-MCP-039-003 | `update_savings_fund` | `{ initialBalance: -1 }` y `{}` | Ambas con `isError: true` (validación Zod); saldo sin cambios |
| TC-MCP-039-004 | `create_savings_goal` | `{ name: "Viaje", targetAmount: 1000000, totalMonths: 3, startMonth: <mes siguiente>, startYear }` | Meta `activa` con `progressPct: 0`; `list_expenses { savingsGoalId }` devuelve 3 aportes `ahorro`/`aporte`, descripciones `Aporte k/3 — Viaje`, suma exactamente 1000000 (333333.33 + 333333.33 + 333333.34), `amount` null |
| TC-MCP-039-005 | `create_savings_goal` (con `purchaseId`) | Deseo `pendiente` creado antes; luego repetir con el mismo deseo; luego con un deseo `comprado` | 1.ª: meta vinculada, `get_savings_goal.purchase` con el deseo; 2.ª: `isError` (409); 3.ª: `isError` (400); inexistente: `isError` (404) |
| TC-MCP-039-006 | `create_savings_goal` | `{ ..., foo: 1 }` o `totalMonths: 0` / `121` / `targetAmount: 0` | `isError: true`; no se crea meta ni aportes |
| TC-MCP-039-007 | `list_savings_goals` | `{}`, `{ status: "activa" }`, `{ status: "completada" }`, `{ status: "x" }` | Lista con derivados; filtro correcto por estado; el valor inválido devuelve `isError` |
| TC-MCP-039-008 | `get_savings_goal` | `{ id }` de la meta del 004; luego tras ejecutar un aporte con `update_expense { id, amount, date }` | `movements` con 3 aportes; tras ejecutar uno: `contributedAmount`, `balance` y `contributionsExecuted` suben, `nextContribution` avanza; un `id` inexistente da `isError` (404) |
| TC-MCP-039-009 | `create_expense` | `{ description, type: "ahorro", amount: 100000, date }` (sin `savingsMovement`) | Gasto con `savingsMovement: "aporte"` |
| TC-MCP-039-010 | `create_expense` | `{ type: "ahorro", savingsMovement: "retiro", amount: 200000, date, savingsGoalId }` | Retiro vinculado: `savingsGoal: {id,name}`; el `balance` de la meta baja 200000 |
| TC-MCP-039-011 | `create_expense` | `{ type: "basico", savingsMovement: "aporte", ... }` y `{ type: "basico", savingsGoalId, ... }` | Ambas `isError` (400); no se crea el gasto |
| TC-MCP-039-012 | `create_expense` | `savingsGoalId` de una meta `cancelada`/`completada` | `isError` (400) |
| TC-MCP-039-013 | `update_expense` | Sobre un aporte materializado: `{ id, type: "lujo" }`, `{ id, savingsMovement: "retiro" }`, `{ id, savingsGoalId: null }` | Las tres `isError` (400, T3). Luego `{ id, plannedAmount: 123456 }` y `{ id, amount, date }`: OK |
| TC-MCP-039-014 | `update_expense` | Sobre un gasto `ahorro` suelto: `{ id, type: "basico" }`; y `{ id, savingsGoalId: null }` sobre uno vinculado | El primero deja `savingsMovement` y `savingsGoal` en null; el segundo desvincula (el saldo pasa al fondo) |
| TC-MCP-039-015 | `list_expenses` | `{ type: "ahorro" }`, `{ savingsMovement: "retiro" }`, `{ savingsGoalId }`, `{ savingsMovement: "x" }` | Filtros correctos y combinables; cada fila trae `savingsMovement` y `savingsGoal`; el valor inválido da `isError` |
| TC-MCP-039-016 | `get_monthly_expense_summary` | `{ year, month }` del mes con un retiro planeado de 300000 y un aporte de 100000 | `plannedTotal`/`byType.ahorro` incluyen solo el aporte; `savingsWithdrawals { planned: 300000, executed: 0, pending: 300000, count: 1 }` |
| TC-MCP-039-017 | `get_budget` | `{ id }` del presupuesto del 016; luego ejecutar el retiro con `update_expense` | `expenses` incluye la fila de retiro pero los totales no; tras ejecutarla `savingsWithdrawals.executed` sube y `executedTotal` no cambia; un retiro con `creditCardId` aparece en `cardTotals` |
| TC-MCP-039-018 | `update_savings_goal` | `{ id, targetAmount: 1500000 }` con 1 aporte ejecutado y 2 futuros | Suma de aportes sigue igual al objetivo; solo cambian los aportes futuros (D9); `{ id, name: "Viaje 2027" }` actualiza la descripción de todos los aportes; un `id` inexistente da `isError` |
| TC-MCP-039-019 | `update_savings_goal` | Meta cuyo calendario ya terminó (sin meses futuros) con `{ id, targetAmount }`; y una meta `completada` con `{ id, totalMonths }` | Ambas `isError` (400) |
| TC-MCP-039-020 | `purchase_savings_goal` | `{ id, amount: <real>, date: <hoy> }` sobre una meta con deseo vinculado y saldo ≠ monto | `{ goal, expenseId, contributionsRemoved, fundAdjustment }`; meta `completada`; retiro ejecutado vinculado; aportes sin ejecutar del mes en curso en adelante eliminados; deseo `comprado`; `get_savings_summary` refleja `fundAdjustment` (sobrante suma, faltante resta) |
| TC-MCP-039-021 | `purchase_savings_goal` | Repetir sobre la misma meta; y con `amount: 0` | `isError` (400) en ambos; sin retiro duplicado |
| TC-MCP-039-022 | `cancel_savings_goal` | `{ id }` de una meta activa con 1 aporte ejecutado | Meta `cancelada`; aportes sin ejecutar del mes actual en adelante eliminados; el saldo ejecutado pasa al fondo (`totalBalance` sin cambios); el deseo vinculado no cambia; repetirlo da `isError` (400) |
| TC-MCP-039-023 | `duplicate_budget` | Origen con aportes de meta y un gasto `ahorro`/`retiro` sin meta | El destino no tiene los aportes de meta y el retiro conserva `savingsMovement: "retiro"` |
| TC-MCP-039-024 | `duplicate_expense` | Sobre un retiro vinculado a una meta | La copia conserva `savingsMovement` y tiene `savingsGoal: null` |
| TC-MCP-039-025 | `tools/list` | Listar tools | Existen las 8 tools nuevas; **no** existe `delete_savings_goal`; los inputs de `create_expense`/`update_expense`/`list_expenses` incluyen los campos nuevos |
| TC-MCP-039-026 | Paridad MCP/REST (AC-18) | `get_savings_summary` y `list_savings_goals` frente a `GET /finances/savings/summary` y `/goals` | Mismos valores |

## Fases de implementación

### Fase 0 — Paquete de aceptación (entregado con este spec)
- [x] `docs/testing/test-039-ahorros-y-metas.md` — casos `TC-039-*` y `TC-MCP-039-*`.
- [x] `backend/test/e2e-039-ahorros-y-metas.e2e-spec.ts`, en rojo. Se usa la convención real `*.e2e-spec.ts`, porque `jest-e2e.json` no ejecuta `*.spec.ts` en `test/`.
- [x] `backend/src/finances/savings-balance.util.spec.ts` (unit, en rojo).

### Fase 1 — Esquema y migración
- [x] Enums `SavingsMovement` y `SavingsGoalStatus`.
- [x] Entidades `SavingsGoal` y `SavingsFund`; `Expense` con columna, relación, `@Check` e `@Index`.
- [x] Migración `1787100000004-AddSavingsAndGoals.ts` (pasos 1–6). ⚠️ Pendiente: verificación en seco con `migration:generate` y ejecución local — no hay Postgres local disponible (Docker no instalado).
- [x] Registro de las entidades en `finances.module.ts`.

### Fase 2 — Gastos: movimiento, vínculo y filtros
- [x] DTOs `create-expense`, `update-expense` y `expenses-query`.
- [x] `ExpensesService`: `resolveSavingsFields()`, join, filtros y `duplicate()`.

### Fase 3 — Metas y fondo
- [x] `budget-calendar.util.ts` (T4) sin romper `debts.service.spec.ts`.
- [x] `savings-balance.util.ts` (pone en verde el unit test).
- [x] DTOs de metas y fondo; `SavingsGoalsService` (`findAll`, `findOne`, `create`, `update`, `remove`, `purchase` y `cancel`, todos transaccionales); `SavingsService` (`getSummary` con una consulta agregada, `updateFund`).
- [x] Controladores con Swagger y `ParseUUIDPipe`.

### Fase 4 — Presupuestos
- [x] `BudgetsService`: retiros fuera de los totales y de `byType`, `savingsWithdrawals`, `cardTotals` con retiros, `findAll`, `findOne` con join, `duplicate()` (exclusión + copia de `savingsMovement`).

### Fase 5 — Frontend
- [x] Leer `frontend/DESIGN.md` y las skills `frontend-design`, `react-best-practices`, `react-hook-form`, `zod`, `tailwind-css-patterns`, `composition-patterns` y `accessibility`.
- [x] Tipos, servicios, hooks, query keys e invalidaciones.
- [x] Componentes y páginas de ahorros; rutas, sidebar y dashboard.
- [x] Formularios de gasto, `ExpenseCard` y `BudgetDetailView` (685 líneas: leer por secciones antes de editar).
- [x] Lista de deseos: "Crear meta" y chip.
- [x] `DESIGN.md`: chip de movimiento (T5).
- [x] `npm run build` y `npm run lint` en `frontend/`.

### Fase 6 — MCP: actualizar `todo-api`
> Detalle en "Evaluación MCP — diseño detallado (@mcp-builder)". Se ejecuta antes de la fase de pruebas e2e para que `@tester` valide también las tools.
- [x] Inyectar `SavingsService` y `SavingsGoalsService` en `McpService` (exportarlos desde `FinancesModule`).
- [x] Modificar `create_expense`, `update_expense` y `list_expenses` (campos y filtros nuevos); actualizar las descripciones de `get_expense`, `get_budget`, `get_monthly_expense_summary`, `duplicate_budget`, `duplicate_expense` y `delete_budget`.
- [x] Agregar las 8 tools nuevas: `get_savings_summary`, `update_savings_fund`, `list_savings_goals`, `get_savings_goal`, `create_savings_goal`, `update_savings_goal`, `purchase_savings_goal` y `cancel_savings_goal` (schemas Zod idénticos a los DTOs). `delete_savings_goal` NO se expone (precedente de deudas).
- [x] Actualizar `docs/mcps/README.md` (propósito, nota spec-039, conteos 50 financieras / 77 totales).
- [x] Actualizar `docs/mcps/finanzas-personales.system-prompt.md` (modelo de datos, herramientas, reglas, flujos y límites) y `finanzas-personales.capacidades.md`.
- [x] Verificar contra `tools/list` y una llamada por tool que el MCP responde según el contrato (casos `TC-MCP-039-001` a `026`).

### Fase 7 — Documentación técnica
- [x] `backend/CLAUDE.md`, `frontend/CLAUDE.md` y el `CLAUDE.md` raíz.
- [x] `spec/backlog.md`: lo que queda fuera del alcance.

### Fase 8 — Pruebas y revisión
- [x] Ensayar la migración en una rama de Neon (Postgres 18, 2026-12-09): 4 gastos `ahorro` antes y después, los 4 `aporte`, con las mismas sumas ejecutada (1.855.676) y planeada (4.755.676). `migration:generate` solo detecta diferencias de nombre de FK (como en las FK anteriores). Las ramas de ensayo se borraron.
- [x] Ronda manual de `test-039` (2026-12-09): ejecutada por Claude en el navegador a petición del usuario; 18/18 tras corregir TC-039-017.
- [x] `npm run test` (151) y e2e `039` (94/94) más regresión `023`, `026`, `035`, `037`, `038`, contra una rama de Neon. En la última pasada un caso de AC-6 falló una vez con 404 al crear la meta y pasó al repetir la suite; causa sin identificar.
- [x] `@reviewer`: pidió cambios; el bloqueante y el mayor se corrigieron (`a5c13c7`, `6f841aa`). Segunda revisión de las correcciones (2026-12-10): APROBADO; quedan sin e2e las guardas nuevas (ver `spec/backlog.md`).

## Cambios durante la implementación

Ajustes sobre lo aprobado, surgidos de la revisión y de las pruebas:

- **T3 / AC-10:** en un aporte materializado tampoco se puede cambiar `budgetId` (400).
- **D9 / AC-9:** un aporte futuro ya ejecutado se conserva y cuenta como comprometido; los aportes recreados toman los números libres más bajos.
- **AC-11:** al eliminar una meta, un aporte futuro ya ejecutado se desvincula en vez de borrarse.
- **AC-12:** la compra solo pasa a `comprado` un deseo que siga `pendiente`.
- **PATCH de meta:** `null` en un campo distinto de `notes` responde 400.
- **MCP:** `err()` devuelve ahora `isError: true` en **todas** las tools de `todo-api`, no solo en las de ahorros (confirmado por el usuario el 2026-12-09).
- **UI:** el chip de meta no activa se muestra en gris con su estado; las tarjetas de gasto reparten los chips en varias líneas; Guardar queda fijo al editar en el presupuesto; `BudgetsService.findAll` incluye `savingsGoal` para contar aportes al borrar.

## Criterios de aceptación

- **AC-1** Todo gasto `ahorro` tiene `savingsMovement` ∈ {`aporte`, `retiro`}; si se omite, el backend asigna `aporte`. Los gastos de otro tipo lo tienen en `null`; lo garantiza un CHECK en la DB.
- **AC-2** Tras la migración, todos los gastos `ahorro` existentes son `aporte` y los totales mensuales históricos no cambian.
- **AC-3** Enviar `savingsMovement` o `savingsGoalId` con un tipo distinto de `ahorro` responde 400. Cambiar el tipo de un gasto `ahorro` a otro limpia ambos campos.
- **AC-4** `GET /finances/budgets/monthly-summary` y `GET /finances/budgets/:id` excluyen los retiros de `plannedTotal`, `executedTotal`, `variance`, `pendingPlannedTotal`, `unplannedTotal` y `byType`, y los reportan en `savingsWithdrawals { planned, executed, pending, count }`. Los aportes siguen contando como gasto del mes. Los retiros con tarjeta sí suman en `cardTotals`.
- **AC-5** El usuario puede registrar y editar el saldo inicial del fondo general.
- **AC-6** `GET /finances/savings/summary` cumple `totalBalance = fund.balance + earmarkedBalance`, con `totalBalance` = inicial + aportes ejecutados − retiros ejecutados. Los saldos proyectados incluyen lo planeado.
- **AC-7** Crear una meta (objetivo, mes/año de inicio, N meses) materializa N aportes planeados `"Aporte k/N — <nombre>"`, uno por mes consecutivo, cuya suma es exactamente el objetivo. Si falta el presupuesto de algún mes, se crea.
- **AC-8** El saldo de una meta es la suma de sus aportes ejecutados menos sus retiros ejecutados; los aportes no ejecutados no cuentan.
- **AC-9** Editar el objetivo o el calendario de una meta redistribuye lo que falta solo entre los aportes de meses futuros (D9), y la suma sigue igual al objetivo. Cambiar el nombre actualiza la descripción de todos sus aportes. Si no quedan meses futuros, responde 400.
- **AC-10** En un aporte materializado no se puede cambiar `type`, `savingsMovement` ni `savingsGoalId` (400); su monto y su ejecución sí se editan.
- **AC-11** Eliminar una meta desasocia sus aportes de meses ≤ actual y sus retiros (pasan al fondo) y elimina los aportes futuros.
- **AC-12** Registrar la compra de una meta crea un retiro ejecutado vinculado, elimina los aportes sin ejecutar del mes actual en adelante, marca la meta `completada` y, si estaba vinculada a un deseo, lo pasa a `comprado`. Repetirlo responde 400.
- **AC-13** Tras la compra, el sobrante de la meta aumenta el saldo del fondo y el faltante lo reduce en la misma cuantía; `fundAdjustment` lo informa.
- **AC-14** Cancelar una meta elimina sus aportes sin ejecutar del mes actual en adelante y devuelve su saldo al fondo.
- **AC-15** Una meta se puede crear desde un deseo `pendiente`, con nombre y monto precargados. Un deseo no puede tener dos metas activas (409) y uno que no está `pendiente` responde 400.
- **AC-16** Duplicar un presupuesto no copia los aportes de meta y conserva `savingsMovement` en los demás gastos `ahorro`. Duplicar un gasto no copia su vínculo con la meta.
- **AC-17** En la UI:
  - `/finances/savings` muestra los saldos (total, fondo, apartado y proyectado) y las metas;
  - el detalle de meta muestra el progreso, el calendario y las acciones;
  - el formulario de gasto muestra Aporte/Retiro y la meta cuando el tipo es `ahorro`;
  - el presupuesto muestra el bloque "A sacar de ahorros este mes";
  - la lista de deseos permite "Crear meta".
- **AC-18** (MCP) El agente puede consultar el resumen de ahorros y las metas, crear una meta, registrar su compra o cancelarla, y clasificar gastos como aporte o retiro, con los mismos resultados que vía REST.

## Pruebas asociadas
- **Manuales:** `docs/testing/test-039-ahorros-y-metas.md` — casos `TC-039-*` y `TC-MCP-039-*`.
- **Automáticas (backend):**
  - `backend/test/e2e-039-ahorros-y-metas.e2e-spec.ts` — AC-1 y AC-3…AC-16 (AC-2 se verifica en el ensayo de migración).
  - `backend/src/finances/savings-balance.util.spec.ts` — calendario con redondeo, redistribución y derivación de saldos.

## Riesgos
- **Borrar un presupuesto** borra en cascada los aportes de meta de ese mes, incluidos los ejecutados, y con ellos baja el saldo de la meta. Es lo mismo que ya pasa con las cuotas de deuda; la advertencia de la UI lo menciona.
- **Cambio de contrato** en `byType.ahorro` y en los totales: hay que actualizar a la vez el frontend y las tools MCP (`get_monthly_expense_summary`, `get_budget`).
- **Postgres 18 en producción frente a 16 en local**: la migración trae enums, CHECK e índices parciales, así que se ensaya en una rama de Neon.

## Aprobación de implementación
> Claude no escribe código de implementación hasta que esta sección esté marcada.
- [x] Paquete (spec + pruebas) aprobado por el usuario ("Implementa el spec", sesión 2026-12-09)
- **Fecha de aprobación:** 2026-12-09
