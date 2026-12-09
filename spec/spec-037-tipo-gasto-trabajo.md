# spec-037 — [DONE] Tipo de gasto `trabajo`

> Estado inicial obligatorio: `[NOT STARTED]`.
> Actualizar a `[IN PROGRESS]`, `[TESTING]` o `[DONE]` según avance.

## Contexto

Hoy cada gasto tiene un `type` de entre `basico`, `lujo`, `ahorro` y
`pago_deuda`. Los gastos de trabajo (suscripciones como Claude o Vercel,
viajes de trabajo, etc.) no tienen dónde caer: terminan mezclados con `basico`
o `lujo`, y el desglose por tipo del presupuesto no permite ver cuánto se va en
trabajo cada mes.

Se agrega un quinto tipo, `trabajo`.

## Alcance

### Incluye

- Valor nuevo `trabajo` en el enum `ExpenseType` (backend, tipo nativo de
  Postgres `expenses_type_enum` y frontend).
- Crear y editar gastos con `type: trabajo` vía REST, MCP y UI (formulario de
  gasto, gasto planeado del presupuesto y edición inline de la card y del
  detalle de presupuesto).
- `trabajo` aparece en el desglose `byType` del resumen mensual y del detalle
  del presupuesto **sin cambios de lógica**: `computeTypeBreakdown()` agrupa
  por el valor que tenga cada gasto.
- Etiqueta "Trabajo" y color de chip propio en la UI.
- Actualizar el system prompt `finanzas-personales` con el tipo nuevo y su
  criterio de uso.

### Decisiones de diseño (confirmadas con el usuario el 2026-12-08)

- **Un valor más del enum, sin subcategoría.** Claude, Vercel o un viaje se
  distinguen por la `description`. No hay campo nuevo.
- **Cuenta en los totales como cualquier otro gasto.** `plannedTotal`,
  `executedTotal`, `variance` y los porcentajes sobre ingresos no cambian de
  fórmula; `trabajo` solo se ve separado en `byType`.
- **Sin filtro por tipo** en la lista de gastos ni en `list_expenses`. Queda
  para un spec futuro si hace falta.
- **Sin reclasificar datos existentes.** La migración no toca filas: los gastos
  de trabajo ya registrados como `basico`/`lujo` se reclasifican a mano (UI o
  asistente) si el usuario lo desea, fuera de este spec.

### Propuestas por confirmar

- **D1 — Color del chip.** Azul ya lo usan el chip de tarjeta en `ExpenseCard`
  y varios tipos de otras entidades; gris, púrpura, verde y rojo ya están
  tomados por los otros cuatro tipos. Se propone **amarillo** con el token
  "Badge advertencia" que ya existe en `DESIGN.md`, en la variante que usan las
  demás cards de finanzas:
  `bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-300`.
  No requiere tokens nuevos.
- **D2 — Reversión de la migración con pérdida.** Si existen gastos `trabajo`
  al hacer `down`, se convierten a `basico` antes de achicar el enum (mismo
  patrón que spec-032 con `waiting` → `on_hold`). El dato "era de trabajo" no
  se recupera.

### Lo que NO incluye

- Subcategorías dentro de trabajo (software, viajes, equipos…).
- Filtro por tipo en la vista de gastos o en el MCP.
- Excluir los gastos de trabajo de los totales, o tratarlos como reembolsables.
- Cambios en ingresos (`IncomeType`) ni en deudas: las cuotas siguen naciendo
  como `pago_deuda`.

## Impacto en el sistema

- **Base de datos:** migración `1787100000002-AddTrabajoToExpenseType.ts`.
  Amplía `expenses_type_enum` con el patrón de spec-032 (crear tipo nuevo,
  migrar la columna, borrar el viejo, renombrar), no con
  `ALTER TYPE ... ADD VALUE`, que no es usable dentro de la transacción de la
  migración. La columna `expenses.type` **no tiene default** (verificar en la
  entidad y en la base antes de escribir el `up`, por si el default heredado de
  `budget_items` sigue vivo). Es la única tabla que usa el tipo desde spec-035.
  Aditiva para los datos; aun así se ensaya en una rama de Neon antes del
  despliegue.
- **Backend** (`backend/src/`):
  - `common/enums/expense-type.enum.ts`: `TRABAJO = 'trabajo'`.
  - DTOs y entidad: sin cambios (usan `@IsEnum(ExpenseType)` y
    `enum: ExpenseType`, toman el valor nuevo solos).
  - `finances/budgets.service.ts`: sin cambios (verificar).
  - `mcp/mcp.service.ts`: los dos `z.enum(['basico', 'lujo', 'ahorro',
    'pago_deuda'])` de `create_expense` y `update_expense` y su `.describe()`.
    Buscar cualquier otro schema con esos literales.
- **Frontend** (`frontend/src/`):
  - `types/index.ts`: `TRABAJO: 'trabajo'` en `ExpenseType`.
  - Mapas `Record<ExpenseType, …>` de etiquetas y colores, que **fallan en
    compilación** si falta la clave nueva (sirve de checklist):
    `components/finances/ExpenseCard.tsx`, `ExpenseForm.tsx`,
    `PlannedExpenseForm.tsx` (además su `z.enum([...])` literal),
    `pages/finances/BudgetDetailView.tsx`.
  - `pages/finances/ExpensesView.tsx`: revisar (usa el tipo, sin mapa propio).
- **Docs:** `backend/CLAUDE.md` (tabla de `Expense`, enums, migraciones),
  `frontend/CLAUDE.md` (enum), `docs/mcps/finanzas-personales.system-prompt.md`.

## Evaluación MCP

**¿Aplica MCP?** Sí.

- **MCP existente a modificar:** `todo-api`. No hay tools nuevas: se amplían
  los schemas Zod de `create_expense` y `update_expense` con `trabajo`. El MCP
  llama al servicio sin pasar por `ValidationPipe`, así que Zod es la única
  validación del enum en ese canal y debe reflejar el enum exactamente.
  `list_expenses`, `get_expense`, `get_budget`, `get_monthly_expense_summary` y
  `duplicate_expense`/`duplicate_budget` devuelven o copian el valor sin cambios.
- **System prompt afectado:** `docs/mcps/finanzas-personales.system-prompt.md`:
  tabla de campos (`type`) y lista "Tipos de gasto", con el criterio:
  `trabajo` = gastos de la actividad profesional (suscripciones de software y
  servicios como Claude o Vercel, viajes y transporte de trabajo, equipos).
  Ante la duda entre `trabajo` y otro tipo, preguntar.
- **Fase de MCP en este spec:** Fase 4 (delegada a `@mcp-builder`).

## Fases de implementación

### Fase 0 — Pruebas (se escriben junto con el spec, en rojo)
- [x] `backend/test/e2e-037-tipo-gasto-trabajo.e2e-spec.ts`
- [x] `docs/testing/test-037-tipo-gasto-trabajo.md`

### Fase 1 — Backend: enum
- [x] `expense-type.enum.ts`: `TRABAJO = 'trabajo'`.
- [x] Confirmar que DTOs, entidad y `computeTypeBreakdown()` no requieren
      cambios.

### Fase 2 — Migración
- [x] `1787100000002-AddTrabajoToExpenseType.ts`: `up` amplía el enum con el
      patrón de spec-032; `down` convierte `trabajo` → `basico` (D2) y lo
      reduce. Comentario: sin backfill.
- [x] Ejecutada contra una rama de Neon (`test-spec-037`, copia de producción, PG18; no hay base local): `enum_range` incluye `trabajo`, los conteos por tipo no cambian (AC-8: 147 basico, 159 lujo, 4 ahorro, 67 pago_deuda) y `down` + `up` verificados.
- [x] `npx eslint <archivos>` **sin `--fix`** y `npm run build`.

> Nota (2026-12-09): al ejecutar e2e-037 por primera vez se corrigió un error
> del propio test (`duplicate` de presupuesto devuelve `data.budget.id`, no
> `data.id`); no cambia lo que se verifica. `@reviewer`: APROBADO; se aplicó su
> corrección del solapamiento de "viajes" en el system prompt.

### Fase 3 — Frontend
> Leer `frontend/DESIGN.md` y las skills `react-best-practices`,
> `react-hook-form`, `zod` y `tailwind-css-patterns` antes de escribir código.
- [x] `types/index.ts`: `TRABAJO`.
- [x] Etiqueta "Trabajo" y color (D1) en los cuatro mapas.
- [x] `PlannedExpenseForm.tsx`: agregar `'trabajo'` al `z.enum` literal.
- [x] `npm run lint` y `npm run build` en `frontend/`.

### Fase 4 — MCP: actualizar `todo-api`
> Se ejecuta antes de las pruebas e2e. Delegada a `@mcp-builder`.
- [x] Schemas Zod de `create_expense` y `update_expense` (y cualquier otro con
      los literales del enum), con su descripción.
- [x] Actualizar `docs/mcps/finanzas-personales.system-prompt.md`.
- [x] Verificar `docs/mcps/README.md` (no hay tools nuevas; confirmar que no
      enumera los tipos).
- [x] `create_expense`/`update_expense` con `trabajo` verificados por JSON-RPC dentro de e2e-037 (AC-6) contra la rama de Neon. Los `TC-MCP-037` manuales con el agente real siguen en la ronda de la Fase 6.

### Fase 5 — Documentación técnica
- [x] `backend/CLAUDE.md`: `Expense.type`, bloque de enums y lista de
      migraciones.
- [x] `frontend/CLAUDE.md`: `ExpenseType`.
- [x] `frontend/DESIGN.md`: documentar el color del tipo de gasto si se
      aprueba D1.

### Fase 6 — Pruebas
- [x] Pruebas automáticas: `npm run test` (120/120) y `e2e-037` (10/10, contra la rama de Neon `test-spec-037`). **No se corrió la suite e2e completa** (los demás e2e tienen la base fija en `localhost:5433` y no hay base local); decisión del usuario 2026-12-09: el spec no toca otra lógica. `TC-MCP-037-002` queda pendiente para después del despliegue.
- [x] Ronda manual de `test-037` con el usuario (6/7 aprobados; TC-MCP-037-002 diferido a después del despliegue).
- [x] `@reviewer` antes de `[DONE]`: APROBADO.

## Criterios de aceptación

- **AC-1:** Se puede crear un gasto con `type: trabajo` vía REST (ejecutado y
  planeado en un presupuesto) y la respuesta lo devuelve tal cual.
- **AC-2:** Se puede cambiar el tipo de un gasto existente a `trabajo` y de
  vuelta a otro tipo vía `PATCH`.
- **AC-3:** Un tipo fuera del enum (ej. `trabajos`) sigue rechazándose con 400.
- **AC-4:** El resumen mensual (`GET /finances/budgets/monthly-summary`) y el
  detalle del presupuesto incluyen una entrada `trabajo` en `byType` con sus
  montos planeado y ejecutado, y esos montos suman en `plannedTotal` y
  `executedTotal` como cualquier otro gasto.
- **AC-5:** Duplicar un gasto `trabajo` (`duplicate_expense`) o un mes que lo
  contenga conserva el tipo.
- **AC-6:** El agente puede crear y actualizar gastos `trabajo` con
  `create_expense`/`update_expense`, y un tipo inválido se rechaza (-32602 o
  `isError`).
- **AC-7:** La UI permite elegir "Trabajo" al crear un gasto, al planearlo en
  un presupuesto y al editarlo inline, y lo muestra con su chip y en el
  desglose por tipo.
- **AC-8:** Los gastos existentes no cambian de tipo tras la migración.

## Pruebas asociadas

- **Manuales:** `docs/testing/test-037-tipo-gasto-trabajo.md` — `TC-037-NNN` y
  `TC-MCP-037-NNN`.
- **Automáticas (backend):** `backend/test/e2e-037-tipo-gasto-trabajo.e2e-spec.ts`,
  en rojo desde el inicio. Cubre AC-1 a AC-6. AC-7 es solo manual y AC-8 se
  verifica en el ensayo de la migración (conteo por tipo antes y después). No
  se agregan unit tests: no hay lógica nueva de servicio.

## Aprobación de implementación
> Claude no escribe código de implementación hasta que esta sección esté marcada.
- [x] Paquete (spec + pruebas) aprobado por el usuario
- **Fecha de aprobación:** 2026-12-08 (D1 y D2 aprobadas como propuestas)
